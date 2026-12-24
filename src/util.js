'use strict';
const { execFile } = require('child_process');
const path = require('path');
const fs = require('fs');
const os = require('os');

const isWin = process.platform === 'win32';
let dataDir = path.join(os.homedir(), '.afinapc');

function setDataDir(d) { dataDir = d; fs.mkdirSync(dataDir, { recursive: true }); }
function getDataDir() { return dataDir; }

// Saída de utilitários do Windows pode vir em UTF-16 (sfc) ou UTF-8.
function decode(buf) {
  if (!buf || !buf.length) return '';
  let zeros = 0;
  const n = Math.min(buf.length, 200);
  for (let i = 0; i < n; i++) if (buf[i] === 0) zeros++;
  if (zeros > n / 4) return buf.toString('utf16le').replace(/^﻿/, '');
  return buf.toString('utf8').replace(/^﻿/, '');
}

function psPath(name) {
  const p = path.join(__dirname, '..', 'ps', name);
  return p.replace('app.asar' + path.sep, 'app.asar.unpacked' + path.sep);
}

function run(file, args = [], opts = {}) {
  return new Promise(resolve => {
    if (!isWin && !opts.anyOS) return resolve({ code: -1, stdout: '', stderr: 'Disponível apenas no Windows.' });
    execFile(file, args, {
      windowsHide: true, encoding: 'buffer', maxBuffer: 1 << 26, timeout: opts.timeout || 120000,
    }, (err, so, se) => {
      resolve({
        code: err ? (typeof err.code === 'number' ? err.code : 1) : 0,
        stdout: decode(so), stderr: decode(se),
      });
    });
  });
}

const PS_HEAD = "[Console]::OutputEncoding=[Text.Encoding]::UTF8;$ProgressPreference='SilentlyContinue';$ErrorActionPreference='Stop';";
const PS_ARGS = ['-NoProfile', '-NonInteractive', '-ExecutionPolicy', 'Bypass'];

function ps(script, opts) { return run('powershell.exe', [...PS_ARGS, '-Command', PS_HEAD + script], opts); }
function psFile(name, args = [], opts) { return run('powershell.exe', [...PS_ARGS, '-File', psPath(name), ...args], opts); }

function parseJson(r, fallback = null) {
  try { return JSON.parse(r.stdout.trim()); } catch { return fallback; }
}

function psq(s) { return String(s).replace(/'/g, "''"); }

function readJson(name, fallback) {
  try { return JSON.parse(fs.readFileSync(path.join(dataDir, name), 'utf8')); } catch { return fallback; }
}
function writeJson(name, data) {
  fs.mkdirSync(dataDir, { recursive: true });
  const file = path.join(dataDir, name), text = JSON.stringify(data, null, 2);
  // Grava ao lado e troca: se o PC desligar no meio, o arquivo antigo continua inteiro.
  try { fs.writeFileSync(file + '.tmp', text, 'utf8'); fs.renameSync(file + '.tmp', file); } catch { fs.writeFileSync(file, text, 'utf8'); }
}

const regAdd = (k, n, t, d) => run('reg', ['add', k, ...(n === '' ? ['/ve'] : ['/v', n]), '/t', t, '/d', String(d), '/f']);
const regDel = (k, n) => run('reg', ['delete', k, ...(n === '' ? ['/ve'] : ['/v', n]), '/f']);
const regKeyExists = async k => (await run('reg', ['query', k])).code === 0;

async function isAdmin() {
  if (!isWin) return false;
  return (await run('reg', ['query', 'HKU\\S-1-5-19'])).code === 0;
}

module.exports = {
  isWin, setDataDir, getDataDir, decode, psPath, run, ps, psFile, parseJson, psq,
  readJson, writeJson, regAdd, regDel, regKeyExists, isAdmin,
};
