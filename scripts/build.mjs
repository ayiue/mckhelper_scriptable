import { readFile, writeFile } from 'node:fs/promises';
const root = new URL('../', import.meta.url);
const read = path => readFile(new URL(path, root), 'utf8');
const parts = await Promise.all(['vendor/qrcode.js', 'vendor/qrcode_UTF8.js', 'vendor/jsencrypt.min.js', 'src/marchkov.js'].map(read));
const { version } = JSON.parse(await read('package.json'));
const header = '// Marchkov Scriptable v' + version + '\n// Variables used by Scriptable.\n// icon-color: deep-blue; icon-glyph: bus;\n// 马池口助手：此文件由 npm run build 生成。只需将本文件导入 Scriptable。\n// Copyright and license notices: LICENSES.txt (distribute alongside this file).\n';
const licenses = await Promise.all(['LICENSE', 'vendor/qrcode.LICENSE', 'vendor/jsencrypt.LICENSE.txt'].map(read));
const notices = ['Marchkov / original project\n' + licenses[0], 'qrcode-generator (including UTF-8 support, Copyright (c) 2011 Kazuhiko Arase)\n' + licenses[1], 'JSEncrypt and bundled components\n' + licenses[2]].join('\n\n');
const qrHdrWhite = await readFile(new URL('src/qr-hdr-white.jpg', root));
const html = (await read('src/ui.html'))
  .replaceAll('__APP_VERSION__', version)
  .replace('__QR_HDR_WHITE__', qrHdrWhite.toString('base64'));
// Keep original vendor sources intact; put their leading license notices in LICENSES.txt.
const withoutLeadingComments = source => source.replace(/^(?:\/\/[^\n]*(?:\n|$)|\s)+/, '');
// RSA runs in an isolated, local WebView with Web Crypto randomness. No CDN.
const output = header + withoutLeadingComments(parts[0]) + '\n' + withoutLeadingComments(parts[1]) + '\nconst APP_VERSION = ' + JSON.stringify(version) + ';\nconst RSA_LIBRARY = ' + JSON.stringify(parts[2]) + ';\nconst HTML_DOCUMENT = ' + JSON.stringify(html) + ';\n' + parts[3] + '\nawait runScriptable();\n';
await writeFile(new URL('LICENSES.txt', root), notices);
await writeFile(new URL('Marchkov.js', root), output);
console.log('Built Marchkov.js (' + Buffer.byteLength(output) + ' bytes)');
