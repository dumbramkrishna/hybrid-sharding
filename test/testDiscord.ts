import { once } from 'node:events';
import { createServer } from 'node:http';

import { WebSocketServer } from 'ws';

import type { AddressInfo } from 'node:net';
import type { WebSocket } from 'ws';

const USER = { id: '1000', username: 'test-bot', discriminator: '0', avatar: null, bot: true };

interface Session {
    shard: number;
    total: number;
    at: number;
    socket: WebSocket;
    /** How many milliseconds later than the others this connection gets its events. */
    lag: number;
}

interface Options {
    /** How many more logins the bot has today. */
    logins?: number;
    /** The lag of a shard's first connection, its second, and so on. */
    lags?: number[];
}

export type TestDiscord = Awaited<ReturnType<typeof startTestDiscord>>;

/** Enough of Discord's REST API and gateway for a bot to log in, deploy commands, and answer them. */
export async function startTestDiscord({ logins = 1000, lags = [] }: Options = {}) {
    const identifies: Session[] = [];
    const requests: string[] = [];
    /** Every answer to a command, by the command's id. */
    const answers = new Map<string, string[]>();
    const open = new Set<Session>();
    let commands = 0;

    const http = createServer((req, res) => {
        const url = `http://${req.headers.host}`;
        const path = (req.url ?? '').replace(/^\/api\/v\d+/, '');
        requests.push(`${req.method} ${path}`);
        let text = '';
        req.setEncoding('utf8').on('data', (chunk: string) => (text += chunk));
        req.on('end', () => {
            const command = /^\/interactions\/(\d+)\//.exec(path)?.[1];
            if (command) {
                answers.set(command, [...(answers.get(command) ?? []), /pid:(\d+)/.exec(text)?.[1] ?? text]);
            }
            const body = path.startsWith('/gateway/bot')
                ? {
                      url: url.replace('http', 'ws'),
                      shards: 1,
                      session_start_limit: { total: 1000, remaining: logins, reset_after: 0, max_concurrency: 1 }
                  }
                : command
                  ? { interaction: { id: command, type: 2 }, resource: { type: 4, message: messageFrom(command) } }
                  : path.includes('/emojis')
                    ? { items: [] }
                    : [];
            res.setHeader('content-type', 'application/json');
            res.end(JSON.stringify(body));
        });
    });
    const gateway = new WebSocketServer({ server: http });
    const port = (): number => (http.address() as AddressInfo).port;

    gateway.on('connection', (socket) => {
        const send = (payload: unknown): void => socket.send(JSON.stringify(payload));
        send({ op: 10, d: { heartbeat_interval: 41_250 } });
        socket.on('message', (data: Buffer) => {
            const { op, d } = JSON.parse(data.toString()) as { op: number; d: { shard: [number, number] } };
            if (op === 1) send({ op: 11 });
            if (op !== 2) return;
            const [shard, total] = d.shard;
            const lag = lags[identifies.filter((session) => session.shard === shard).length] ?? 0;
            const session = { shard, total, at: Date.now(), socket, lag };
            identifies.push(session);
            open.add(session);
            socket.on('close', () => open.delete(session));
            send({
                op: 0,
                t: 'READY',
                s: 1,
                d: {
                    v: 10,
                    user: USER,
                    guilds: [],
                    session_id: `s${identifies.length}`,
                    resume_gateway_url: `ws://127.0.0.1:${port()}`,
                    shard: d.shard,
                    application: { id: USER.id, flags: 0 }
                }
            });
        });
    });

    /** Sends an event to every connection of a shard, like Discord does. */
    function dispatch(shard: number, t: string, d: unknown): void {
        const event = JSON.stringify({ op: 0, t, s: 2, d });
        for (const session of open) {
            if (session.shard !== shard) continue;
            if (session.lag === 0) session.socket.send(event);
            else setTimeout(() => session.socket.send(event), session.lag);
        }
    }

    http.listen(0, '127.0.0.1');
    await once(http, 'listening');
    return {
        api: `http://127.0.0.1:${port()}/api`,
        identifies,
        requests,
        answers,
        open,
        dispatch,
        /** Runs /ping on a shard and returns the command's id. */
        ping(shard: number): string {
            const id = String(10_000_000_000_000_000n + BigInt(++commands));
            answers.set(id, []);
            dispatch(shard, 'INTERACTION_CREATE', {
                id,
                application_id: USER.id,
                type: 2,
                token: `token${id}`,
                version: 1,
                channel_id: '3000',
                channel: { id: '3000', type: 1 },
                user: { id: '2000', username: 'someone', discriminator: '0', avatar: null },
                app_permissions: '0',
                locale: 'en-US',
                entitlements: [],
                authorizing_integration_owners: {},
                context: 1,
                attachment_size_limit: 10_485_760,
                data: { id: '4000', name: 'ping', type: 1 }
            });
            return id;
        },
        close(): void {
            for (const socket of gateway.clients) socket.terminate();
            http.close();
            http.closeAllConnections();
        }
    };
}

function messageFrom(id: string) {
    return {
        id,
        type: 0,
        channel_id: '3000',
        author: USER,
        content: '',
        timestamp: '2026-01-01T00:00:00.000Z',
        edited_timestamp: null,
        tts: false,
        mention_everyone: false,
        mentions: [],
        mention_roles: [],
        attachments: [],
        embeds: [],
        components: [],
        pinned: false,
        flags: 0
    };
}
