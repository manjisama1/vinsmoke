import { Command, plug, reloadPlugins, lang } from '../lib/index.js';

const parseUrls = text => text
    ?.split(/[\s,\n\r]+/)
    .filter(v => v.includes('gist.github.com') || v.includes('github.com/gist')) ?? [];
const parseNames = text => text?.split(/[\s,]+/).filter(v => v.trim()) ?? [];
const split = results => [results.filter(r => r.success), results.filter(r => !r.success)];
const merge = (...parts) => parts.filter(Boolean).join('\n').trim();

const getFailureStr = ({ error, details }) => {
    const dStr = [details ?? []].flat().map(d => `> ${d}`).join('\n');
    return lang.plugins.plugin.validationFailed.format(error, dStr).trim();
};

const formatResults = results => {
    const { installedMulti, pluginItem, failedMulti, failedItem } = lang.plugins.plugin;
    const [ok, err] = split(results);
    return merge(
        ok.length && installedMulti.format(ok.length, ok.map((r, i) => pluginItem.format(i + 1, r.filename, r.commandDisplay)).join('')),
        err.length && failedMulti.format(err.length, err.map((r, i) => failedItem.format(i + 1, r.originalFilename || '?', r.error, r.details?.map(d => `> ${d}`).join('\n') || '')).join('')),
    );
};

const formatReloadResults = results => {
    const { pluginItem } = lang.plugins.plugin;
    const { failedMulti, item } = lang.plugins.plugout;
    const [ok, err] = split(results);
    return merge(
        ok.length && lang.plugins.reload.doneMulti.format(ok.length, ok.map((r, i) => pluginItem.format(i + 1, r.filename, r.commandDisplay)).join('')),
        err.length && failedMulti.format(err.length, err.map((r, i) => item.format(i + 1, `${r.filename || r.identifier}: ${r.error}`)).join('')),
    );
};

Command({
    pattern: 'plugin ?(.*)',
    aliases: ['plug', 'install'],
    description: lang.plugins.plugin.desc,
    category: 'owner',
    sudo: true,
}, async (message, match) => {
    const input = match?.trim() || '';
    const urls = parseUrls(input || message.quoted?.text);
    if (!urls.length && input && !input.includes('github.com')) {
        const info = await plug.getPluginInfo(input);
        return await message.send(info?.gistUrl || lang.plugins.plugin.notFound.format(input));
    }
    if (!urls.length) return await message.send(lang.plugins.plugin.replyOrAttach);
    const res = await plug.installPlugins(urls);
    if (res.some(r => r.success)) await reloadPlugins();
    if (res.length > 1) return await message.send(formatResults(res));
    const [r] = res;
    return await message.send(r.success ? lang.plugins.plugin.installed.format(r.filename, r.commandDisplay) : getFailureStr(r));
});

Command({
    pattern: 'plugout ?(.*)',
    aliases: ['unplug', 'uninstall', 'remove'],
    description: lang.plugins.plugout.desc,
    category: 'owner',
    sudo: true,
}, async (message, match) => {
    const names = parseNames(match?.trim());
    if (!names.length) return await message.send(lang.plugins.plugout.provide);
    const res = await plug.uninstallPlugins(names);
    const [ok, err] = split(res);
    if (ok.length) await reloadPlugins();
    if (res.length === 1) return await message.send(res[0].success ? lang.plugins.plugout.removed.format(res[0].filename) : res[0].error);
    const { removedMulti, failedMulti, item } = lang.plugins.plugout;
    return await message.send(merge(
        ok.length && removedMulti.format(ok.length, ok.map((r, i) => item.format(i + 1, r.filename)).join('')),
        err.length && failedMulti.format(err.length, err.map((r, i) => item.format(i + 1, r.error)).join('')),
    ));
});

Command({
    pattern: 'reloadplugin ?(.*)',
    aliases: ['reload', 'updateplugin', 'upplug'],
    description: lang.plugins.reload.desc,
    category: 'owner',
    sudo: true,
}, async (message, match) => {
    const names = parseNames(match?.trim());
    if (!names.length) return await message.send(lang.plugins.reload.provide);
    const res = await plug.updatePlugins(names);
    if (res.some(r => r.success)) await reloadPlugins();
    if (res.length > 1) return await message.send(formatReloadResults(res));
    const [r] = res;
    return await message.send(r.success ? lang.plugins.reload.done.format(r.filename, r.commandDisplay) : (r.details ? getFailureStr(r) : r.error));
});