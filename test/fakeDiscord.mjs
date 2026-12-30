import { once } from 'node:events';
import { createServer } from 'node:http';

import { WebSocketServer } from 'ws';

const USER = { id: '1000', username: 'fake', discriminator: '0', avatar: null, bot: true };

/** Enough of Discord's REST API and gateway for a bot to log in, deploy commands, and stay connected. */
export async function startFakeDiscord() {
    const identifies = [];
    const requests = [];
    const open = new Set();

    const http = createServer((req, res) => {
        const url = `http://${req.headers.host}`;
        const path = req.url.replace(/^\/api\/v\d+/, '');
        requests.push(`${req.method} ${path}`);
        const body = path.startsWith('/gateway/bot')
            ? {
                  url: url.replace('http', 'ws'),
                  shards: 1,
                  session_start_limit: { total: 1000, remaining: 1000, reset_after: 0, max_concurrency: 1 }
              }
            : path.includes('/emojis')
              ? { items: [] }
              : [];
        res.setHeader('content-type', 'application/json');
        req.resume().on('end', () => res.end(JSON.stringify(body)));
    });
    const gateway = new WebSocketServer({ server: http });

    gateway.on('connection', (socket) => {
        const send = (payload) => socket.send(JSON.stringify(payload));
        send({ op: 10, d: { heartbeat_interval: 41_250 } });
        socket.on('message', (data) => {
            const { op, d } = JSON.parse(data);
            if (op === 1) send({ op: 11 });
            if (op !== 2) return;
            const [shard, total] = d.shard;
            identifies.push({ shard, total, at: Date.now() });
            open.add(shard);
            socket.on('close', () => open.delete(shard));
            send({
                op: 0,
                t: 'READY',
                s: 1,
                d: {
                    v: 10,
                    user: USER,
                    guilds: [],
                    session_id: `s${shard}`,
                    resume_gateway_url: `ws://127.0.0.1:${http.address().port}`,
                    shard: d.shard,
                    application: { id: USER.id, flags: 0 }
                }
            });
        });
    });

    http.listen(0, '127.0.0.1');
    await once(http, 'listening');
    return {
        api: `http://127.0.0.1:${http.address().port}/api`,
        identifies,
        requests,
        open,
        close() {
            for (const socket of gateway.clients) socket.terminate();
            http.close();
            http.closeAllConnections();
        }
    };
}
