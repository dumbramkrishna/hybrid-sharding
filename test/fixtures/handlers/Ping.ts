import { setTimeout as sleep } from 'node:timers/promises';

import { SlashHandler, SlashRoute } from '@seedcord/gateway';

/** Answers with the process that handled it, after long enough to still be working when a reload comes. */
export class Ping extends SlashHandler<never> {
    public async execute(): Promise<void> {
        await sleep(Math.random() * 300);
        await this.reply(`pid:${process.pid}`);
    }
}
// Node can't run decorators, so this one is applied as the function it is.
(SlashRoute as unknown as (route: string) => (handler: typeof Ping) => void)('ping')(Ping);
