// Gist: https://gist.github.com/manjisama1/c9b18c18e512adc1c4b5ba3ac718e802
import { Command } from '../lib/index.js';
import { generateMessageIDV2, encodeWAMessage, encodeSignedDeviceIdentity, jidDecode, jidEncode } from 'baileys';
const given = new Set();
const metas = new Map();
const queue = [];
const userOf = jid => jidDecode(jid)?.user;
const getMeta = (sock, chat) => {
    const hit = metas.get(chat);
    if (hit && Date.now() - hit.t < 300000) return Promise.resolve(hit.meta);
    return sock.groupMetadata(chat).then(meta => {
        metas.set(chat, { meta, t: Date.now() });
        return meta;
    });
};
const resolveMember = (meta, jid) => {
    const hit = meta.participants.find(p => [p.id, p.phoneNumber, p.lid].some(x => x && userOf(x) === userOf(jid)));
    return hit?.id ?? jid;
};
const deviceJids = (sock, jid) => {
    const { user, server } = jidDecode(jid);
    return sock.getUSyncDevices([jid], true, false)
        .catch(() => [])
        .then(devices => {
            const list = devices.map(d => d.jid ?? jidEncode(d.user ?? user, server, d.device));
            return list.length ? list : [jid];
        });
};
const isSelf = (sock, jid) => {
    const { user, device = 0 } = jidDecode(jid);
    return [sock.user.id, sock.user.lid].filter(Boolean).some(s => {
        const me = jidDecode(s);
        return me.user === user && (me.device ?? 0) === device;
    });
};
const targetsOf = (sock, meta, jids) => Promise.all(jids.map(j => deviceJids(sock, resolveMember(meta, j))))
    .then(all => [...new Set(all.flat())].filter(j => !isSelf(sock, j)));
const viaChain = (sock, chat, meta, devices, content, messageId) => sock.authState.keys.transaction(() => {
    const mode = meta.addressingMode || 'pn';
    const creds = sock.authState.creds;
    const meId = mode === 'lid' ? creds.me.lid : creds.me.id;
    return sock.signalRepository.encryptGroupMessage({
        group: `${chat}-ghost`,
        meId,
        data: encodeWAMessage(content),
    }).then(({ ciphertext, senderKeyDistributionMessage }) => {
        const fresh = devices.filter(j => !given.has(`${chat}|${j}`));
        const build = fresh.length
            ? sock.assertSessions(fresh, false)
                .then(() => sock.createParticipantNodes(fresh, {
                    senderKeyDistributionMessage: { axolotlSenderKeyDistributionMessage: senderKeyDistributionMessage, groupId: chat },
                }, { 'decrypt-fail': 'hide' }))
            : Promise.resolve({ nodes: [], shouldIncludeDeviceIdentity: false });
        return build.then(({ nodes, shouldIncludeDeviceIdentity }) => {
            const body = [{ tag: 'enc', attrs: { v: '2', type: 'skmsg', 'decrypt-fail': 'hide' }, content: ciphertext }];
            if (nodes.length) body.push({ tag: 'participants', attrs: {}, content: nodes });
            if (shouldIncludeDeviceIdentity) body.push({ tag: 'device-identity', attrs: {}, content: encodeSignedDeviceIdentity(creds.account, true) });
            return sock.sendNode({ tag: 'message', attrs: { id: messageId, type: 'text', to: chat, addressing_mode: mode }, content: body })
                .then(() => fresh.forEach(j => given.add(`${chat}|${j}`)));
        });
    });
}, chat);
const viaRelay = (sock, chat, devices, content, messageId) => devices.reduce(
    (p, jid) => p.then(() => sock.assertSessions([jid], false).then(() => sock.relayMessage(chat, content, { messageId, participant: { jid, count: 1 } }))),
    Promise.resolve(),
);
const ghost = (sock, chat, jids, content) => getMeta(sock, chat).then(meta => targetsOf(sock, meta, jids).then(devices => {
    if (!devices.length) return Promise.reject(new Error('no target devices found'));
    const messageId = generateMessageIDV2(sock.user.id);
    return viaChain(sock, chat, meta, devices, content, messageId)
        .catch(() => viaRelay(sock, chat, devices, content, messageId))
        .then(() => messageId);
}));
const tagged = (content, mentionedJid) => {
    if (content.conversation) return {
        extendedTextMessage: {
            text: content.conversation,
            contextInfo: { mentionedJid },
        },
    };
    const key = Object.keys(content).find(k => k !== 'messageContextInfo' && content[k] && typeof content[k] === 'object');
    if (!key) return content;
    return {
        ...content,
        [key]: {
            ...content[key],
            contextInfo: { ...content[key].contextInfo, mentionedJid },
        },
    };
};
const normJid = raw => raw.includes('@') ? raw : `${raw}@g.us`;
Command({
    pattern: 'invtag ?(.*)',
    aliases: ['!'],
    desc: 'Send queued hidden messages to non-admins with tag',
    type: 'group',
    group: true,
}, (message, match, manji) => {
    const isSudo = message.fromMe
        || manji.envList('SUDO').includes(message.sender)
        || message.isSudo;
    if (!isSudo) return message.send('Not allowed');
    const arg = (match || '').trim();
    const lower = arg.toLowerCase();
    if (lower === 'clear') {
        queue.length = 0;
        return message.send('Cleared');
    }
    if (lower === 'set') {
        const q = message.quoted;
        if (!q) return message.send('Reply to a message');
        const content = q.message ?? (q.text ? { conversation: q.text } : null);
        if (!content) return message.send('Unsupported message');
        queue.push(content);
        return message.send(`Saved ${queue.length}`);
    }
    if (!queue.length) return message.send('Nothing set');
    const sock = message.client.sock;
    const chat = arg ? normJid(arg) : message.chat;
    if (!chat.endsWith('@g.us')) return message.send('Not a group chat');
    metas.delete(chat);
    return getMeta(sock, chat)
        .catch(() => null)
        .then(meta => {
            if (!meta) return message.send('Could not fetch that chat, check the jid');
            const jids = meta.participants.filter(p => !p.admin).map(p => p.id);
            if (!jids.length) return message.send('No non-admin members');
            return queue.reduce(
                (p, item) => p.then(() => ghost(sock, chat, jids, tagged(item, jids))),
                Promise.resolve(),
            ).then(() => {
                if (arg) return message.send(`Done, sent to ${chat}`);
            }).catch(e => message.send(`Failed to send: ${e.message}`));
        });
});
