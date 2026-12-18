import {
    Command,
    tempDir,
    pinterest,
    lang,
    config,
    stickerPack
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
import { setTimeout as wait } from 'timers/promises';
const root = path.dirname(fileURLToPath(import.meta.url));
const dbSet = path.join(root, '..', 'lib', 'db', 'sticker.json');
const LIMIT = 4;
const ALBUM = 10;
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
const store = (file, init, fn) => {
    let data = init;
    try { data = JSON.parse(fs.readFileSync(file, 'utf8')); } catch {}
    if (!fn) return data;
    data = fn(data);
    fs.mkdirSync(path.dirname(file), { recursive: true });
    fs.writeFileSync(file, JSON.stringify(data, null, 2));
    return data;
};
const makeIt = async (url, mode, set) => {
    let buf = null;
    for (let i = 1; i <= 3 && !buf; i++) {
        buf = (await axios.get(url, {
            responseType: 'arraybuffer',
            timeout: 10000,
            maxContentLength: MAXB,
            maxBodyLength: MAXB,
            headers: { 'User-Agent': 'Mozilla/5.0' },
        }).catch(() => null))?.data;
        if (!buf && i < 3) await wait(i * 600);
    }
    if (!buf || mode !== 's') return buf || null;
    const src = path.join(tempDir, `pin_${Date.now()}_${Math.random().toString(36).slice(2, 7)}.jpg`);
    const temps = [src];
    const steps = [set.ratio && set.ratio !== '0' && (file => cropImage(file, { ratio: set.ratio })), SHAPES[set.type]].filter(Boolean);
    try {
        fs.writeFileSync(src, buf);
        let cur = src;
        for (const step of steps) {
            cur = await step(cur);
            temps.push(cur);
        }
        return await sticker(cur) || null;
    } catch {
        return null;
    } finally {
        temps.forEach(file => fs.rmSync(file, { force: true }));
    }
};
const parse = rest => {
    const list = [...rest];
    const mode = MODES.includes(list[0]) ? list.shift() : 's';
    const count = list[0] && !isNaN(list[0]) ? parseInt(list.shift()) : (mode === 'i' ? 5 : 50);
    return { mode, count, query: list.join(' ') };
};

Command({
    pattern: 'pinterest ?(.*)',
    aliases: ['pt'],
    desc: lang.plugins.pinterest.desc,
    type: 'media',
}, async (message, match) => {
    const args = (match || '').trim().split(/\s+/).filter(Boolean);
    const flag = args.at(-1) === '-pack';
    if (flag) args.pop();
    if (!args.length) return message.send(lang.plugins.pinterest.usage.format(config.PREFIX));
    const { mode, count, query } = parse(args);
    if (!query) return message.send(lang.plugins.pinterest.no_query);
    const links = [...new Set(await pinterest(query) || [])];
    if (!links.length) return message.send(lang.plugins.pinterest.no_results);
    const set = { ...DEFAULT, ...store(dbSet, {}).settings };
    const pack = flag && mode !== 'i';
    const total = mode === 'i' ? Math.min(count, ALBUM) : pack ? Math.min(count, 60) : count;
    const bufs = [];
    let got = 0;
    while (links.length && got < total) {
        const batch = (await Promise.all(links.splice(0, Math.min(LIMIT, total - got)).map(url => makeIt(url, mode, set)))).filter(Boolean);
        got += batch.length;
        if (mode === 'i' || pack) bufs.push(...batch);
        else for (const buf of batch) await message.send({ sticker: buf });
    }
    if (!got) return message.send(lang.plugins.pinterest.no_results);
    if (pack) return message.send(await stickerPack(bufs));
    if (bufs.length) await message.send(bufs.length > 1 ? { album: bufs.map(image => ({ image })) } : bufs[0]);
});

Command({
    pattern: 'ssize ?(.*)',
    desc: lang.plugins.ssize.desc,
    type: 'sticker',
}, async (message, match) => {
    const set = { ...DEFAULT, ...store(dbSet, {}).settings };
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
    if (ok.length) store(dbSet, {}, () => ({ settings: set }));
    const res = [
        ok.length ? lang.plugins.ssize.updated.format(ok.join('\n')) : '',
        bad.length ? lang.plugins.ssize.failed.format(bad.join('\n')) : '',
    ].filter(Boolean).join('\n');
    return message.send(res || lang.plugins.ssize.no_updates);
});