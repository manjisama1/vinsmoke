import {
    Command,
    tempDir,
    pinterest,
    lang,
    config,
    downLoad,
} from '../lib/index.js';
import {
    cropImage,
    roundedCrop,
    circleCrop,
    sticker,
} from '../lib/functions.js';
import axios from 'axios';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
const root = path.dirname(fileURLToPath(import.meta.url));
const media = path.join(root, '..', 'media');
const dbSet = path.join(root, '..', 'lib', 'db', 'sticker.json');
const dbPin = path.join(media, 'pin.json');
const active = new Map();
const LIMIT = 4;
const COOL = 300;
const MAXB = 20 * 1024 * 1024;
const MODES = ['i', 's'];
const DEFAULT = {
    ratio: '1:1',
    placement: 1,
    type: '0',
};
const SHAPES = {
    circle: circleCrop,
    rounded: file => roundedCrop(file, 0.1),
};
const RULES = {
    ratio: v => /^\d+:\d+$/.test(v) || v === '0',
    placement: v => ['0', '1', '2'].includes(v),
    type: v => ['0', 'circle', 'rounded'].includes(v.toLowerCase()),
};
const BLOCKED = [
    /^(0|10|127)\./,
    /^169\.254\./,
    /^172\.(1[6-9]|2\d|3[01])\./,
    /^192\.168\./,
    /^100\.(6[4-9]|[7-9]\d|1[01]\d|12[0-7])\./,
    /^f[cd]/,
    /^fe80/,
];
const wait = ms => new Promise(r => setTimeout(r, ms));
const del = file => {
    try {
        fs.rmSync(file, { force: true });
    } catch {}
};
const isSafe = url => {
    try {
        const u = new URL(url);
        if (!/^https?:$/.test(u.protocol)) return false;
        const host = u.hostname.toLowerCase().replace(/^\[|\]$/g, '');
        if (['localhost', '0.0.0.0', '::1'].includes(host)) return false;
        if (host.endsWith('.local')) return false;
        return !BLOCKED.some(re => re.test(host));
    } catch {
        return false;
    }
};
const getSet = () => {
    if (!fs.existsSync(dbSet)) {
        fs.mkdirSync(path.dirname(dbSet), { recursive: true });
        fs.writeFileSync(dbSet, JSON.stringify({ settings: DEFAULT }));
    }
    try {
        return JSON.parse(fs.readFileSync(dbSet, 'utf8')).settings;
    } catch {
        return { ...DEFAULT };
    }
};
const readQ = () => {
    try {
        const raw = JSON.parse(fs.readFileSync(dbPin, 'utf8'));
        return {
            type: raw.type || 's',
            links: [...new Set(raw.links || [])],
        };
    } catch {
        return {
            type: 's',
            links: [],
        };
    }
};
const saveQ = q => {
    fs.mkdirSync(media, { recursive: true });
    fs.writeFileSync(dbPin, JSON.stringify(q, null, 2));
};
const addQ = (urls, type) => {
    const q = readQ();
    const next = {
        type: type || q.type,
        links: [...new Set([...q.links, ...urls])],
    };
    saveQ(next);
    return next;
};
const dropQ = urls => {
    const q = readQ();
    saveQ({
        ...q,
        links: q.links.filter(u => !urls.includes(u)),
    });
};
const getDoc = async message => {
    const file = await downLoad(message.raw, 'path') || await downLoad(message.quoted, 'path');
    if (!file) return null;
    const text = fs.readFileSync(file, 'utf8');
    del(file);
    return [...new Set(text.match(/https?:\/\/[^\s]+/g) || [])].filter(isSafe);
};
const search = async (query, count) => {
    const res = await axios.post(config.PIN_API || 'http://localhost:3000/scrape', {
        input: query,
        desiredCount: count,
    }, { timeout: 15000 }).catch(() => null);
    const links = res?.data?.data || (query.startsWith('http') ? [] : await pinterest(query));
    return links.slice(0, count);
};
const getBuf = async url => {
    for (let i = 1; i <= 3; i++) {
        try {
            const res = await axios.get(url, {
                responseType: 'arraybuffer',
                timeout: 10000,
                maxContentLength: MAXB,
                maxBodyLength: MAXB,
                headers: { 'User-Agent': 'Mozilla/5.0' },
            });
            return res.data;
        } catch {
            if (i < 3) await wait(i * 600);
        }
    }
    return null;
};
const tmpName = () => path.join(tempDir, `pin_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`);
const makeIt = async (url, mode, set) => {
    const buf = await getBuf(url);
    if (!buf || mode !== 's') return buf;
    const src = tmpName();
    const temps = [src];
    try {
        fs.writeFileSync(src, buf);
        let cur = src;
        if (set.ratio && set.ratio !== '0') {
            cur = await cropImage(cur, { ratio: set.ratio });
            temps.push(cur);
        }
        const shape = SHAPES[set.type];
        if (shape) {
            cur = await shape(cur);
            temps.push(cur);
        }
        return await sticker(cur) || null;
    } catch {
        return null;
    } finally {
        temps.forEach(del);
    }
};
const sendIt = (message, buf, mode) => message.send(mode === 's' ? { sticker: buf } : buf).catch(() => null);
const runQ = async message => {
    const state = { stopped: false };
    active.set(message.chat, state);
    let sent = 0;
    let seen = 0;
    try {
        while (!state.stopped) {
            const { type, links } = readQ();
            const batch = links.slice(0, LIMIT);
            if (!batch.length) break;
            const set = getSet();
            const bufs = await Promise.all(batch.map(url => makeIt(url, type, set)));
            const done = [];
            for (const [i, buf] of bufs.entries()) {
                if (state.stopped) break;
                seen++;
                done.push(batch[i]);
                if (buf && await sendIt(message, buf, type)) sent++;
            }
            dropQ(done);
            await wait(COOL);
        }
    } finally {
        active.delete(message.chat);
    }
    return {
        sent,
        seen,
        stopped: state.stopped,
    };
};
const start = async (message, done) => {
    const { sent, seen, stopped } = await runQ(message);
    if (stopped) return message.send(lang.plugins.pinterest.stopped.format(sent, seen));
    if (done) return message.send(done.format(sent));
};
const parse = (rest, fixed) => {
    const list = [...rest];
    const mode = fixed || (MODES.includes(list[0]) ? list.shift() : 's');
    const count = list[0] && !isNaN(list[0]) ? parseInt(list.shift()) : (mode === 'i' ? 5 : 50);
    return {
        mode,
        count,
        query: list.join(' '),
    };
};
Command({
    pattern: 'pinterest ?(.*)',
    aliases: ['pt'],
    desc: lang.plugins.pinterest.desc,
    type: 'media',
}, async (message, match) => {
    const text = (match || '').trim();
    const args = text.split(/\s+/);
    const cmd = args[0].toLowerCase();
    const isDoc = message.quoted?.document?.txt;
    if (!text) {
        if (!isDoc) return message.send(lang.plugins.pinterest.usage.format(config.PREFIX));
        const found = await getDoc(message);
        if (!found) return message.send(lang.plugins.pinterest.failed);
        if (!found.length) return message.send(lang.plugins.pinterest.no_links);
        addQ(found, 's');
        return start(message, lang.plugins.pinterest.file_done);
    }
    if (cmd === 'stop') {
        const state = active.get(message.chat);
        if (!state) return message.send(lang.plugins.pinterest.no_active);
        state.stopped = true;
        return;
    }
    if (cmd === 'go') {
        if (!readQ().links.length) return message.send(lang.plugins.pinterest.queue_empty);
        return start(message, lang.plugins.pinterest.queue_done);
    }
    if (cmd === 'add') {
        const { mode, count, query } = parse(args.slice(1));
        if (isDoc) {
            const found = await getDoc(message);
            if (!found) return message.send(lang.plugins.pinterest.failed);
            if (!found.length) return message.send(lang.plugins.pinterest.no_links);
            return message.send(lang.plugins.pinterest.add_done.format(addQ(found, mode).links.length));
        }
        if (!query) return message.send(lang.plugins.pinterest.add_usage.format(config.PREFIX));
        const found = [];
        for (const item of query.split(',').map(x => x.trim()).filter(Boolean)) found.push(...await search(item, count));
        return message.send(lang.plugins.pinterest.add_done.format(addQ(found, mode).links.length));
    }
    if (!MODES.includes(cmd)) return message.send(lang.plugins.pinterest.invalid_mode);
    const { mode, count, query } = parse(args.slice(1), cmd);
    if (!query) return message.send(lang.plugins.pinterest.no_query);
    const links = await search(query, count);
    if (!links.length) return message.send(lang.plugins.pinterest.no_results);
    addQ(links, mode);
    return start(message);
});
Command({
    pattern: 'ssize ?(.*)',
    desc: lang.plugins.ssize.desc,
    type: 'sticker',
}, async (message, match) => {
    const set = getSet();
    const keys = Object.keys(set);
    if (!match?.trim()) {
        const list = keys.map((k, i) => `${i + 1}. ${k[0].toUpperCase() + k.slice(1)}: ${set[k]}`).join('\n');
        return message.send(lang.plugins.ssize.current.format(list));
    }
    const ok = [];
    const bad = [];
    for (const item of match.split(',').map(x => x.trim()).filter(Boolean)) {
        const [n, v] = item.split('=').map(x => x.trim());
        const key = keys[parseInt(n) - 1];
        if (!v || !key) {
            bad.push(lang.plugins.ssize.invalid_index.format(item));
            continue;
        }
        if (!RULES[key]?.(v)) {
            bad.push(`${key}: ${v} -> ${lang.plugins.ssize[`invalid_${key}`]}`);
            continue;
        }
        set[key] = v.toLowerCase();
        ok.push(`${key}: ${set[key]}`);
    }
    fs.writeFileSync(dbSet, JSON.stringify({ settings: set }, null, 2));
    const res = [
        ok.length ? lang.plugins.ssize.updated.format(ok.join('\n')) : '',
        bad.length ? lang.plugins.ssize.failed.format(bad.join('\n')) : '',
    ].filter(Boolean).join('\n');
    return message.send(res || lang.plugins.ssize.no_updates);
});