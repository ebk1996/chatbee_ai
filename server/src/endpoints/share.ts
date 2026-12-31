import express from 'express';
import RequestHandler from "./base";

export default class ShareRequestHandler extends RequestHandler {
    async handler(req: express.Request, res: express.Response) {
        const { nanoid } = await import('nanoid'); // esm

        const body = req.body;
        if (!body || !Array.isArray(body.messages) || body.messages.length === 0 || body.messages.length > 100) {
            res.sendStatus(400);
            return;
        }

        if (body.title !== undefined && (typeof body.title !== 'string' || body.title.length > 200)) {
            res.sendStatus(400);
            return;
        }

        const serialized = JSON.stringify({
            title: body.title,
            messages: body.messages,
        });
        if (Buffer.byteLength(serialized, 'utf8') > 512 * 1024) {
            res.sendStatus(413);
            return;
        }

        for (let length = 5; length < 24; length += 2) {
            const id = nanoid(length);
            if (await this.context.database.createShare(null, id)) {
                await this.context.objectStore.put(
                    'chats/' + id + '.json',
                    serialized,
                    'application/json',
                );
                res.json({ id });
                return;
            }
        }

        res.sendStatus(500);
    }
}