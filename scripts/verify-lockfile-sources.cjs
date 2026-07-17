#!/usr/bin/env node
const fs = require('fs');
const path = require('path');
const { URL } = require('url');

const allowedHostChecks = [
  (h) => h.endsWith('npmjs.org'),
  (h) => h.endsWith('github.com'),
  (h) => h.endsWith('codeload.github.com'),
  (h) => h.endsWith('yarnpkg.com'),
  (h) => h.endsWith('npm.pkg.github.com'),
];

const isAllowedHost = (host) => allowedHostChecks.some((fn) => fn(host));

function findUrls(obj, pathPrefix = '') {
  const found = [];
  if (!obj || typeof obj !== 'object') return found;
  for (const [k, v] of Object.entries(obj)) {
    const curPath = pathPrefix ? `${pathPrefix}.${k}` : k;
    if (typeof v === 'string') {
      // Only consider known package source fields and ignore metadata like funding URLs
      const keyName = k.toLowerCase();
      if ((keyName === 'resolved' || keyName === 'tarball' || keyName === 'url' || curPath.endsWith('dist.tarball')) && (v.startsWith('http://') || v.startsWith('https://'))) {
        // ignore funding entries under packages.*.funding
        if (curPath.includes('.funding')) continue;
        found.push({ key: curPath, url: v });
      }
    } else if (typeof v === 'object') {
      found.push(...findUrls(v, curPath));
    }
  }
  return found;
}

try {
  const lockPath = path.resolve(process.cwd(), 'package-lock.json');
  if (!fs.existsSync(lockPath)) {
    console.log('No package-lock.json found, skipping lockfile source verification.');
    process.exit(0);
  }

  const raw = fs.readFileSync(lockPath, 'utf8');
  const parsed = JSON.parse(raw);
  const urls = findUrls(parsed);
  const bad = [];

  for (const { key, url } of urls) {
    try {
      const u = new URL(url);
      if (!isAllowedHost(u.host)) {
        bad.push({ key, url: url });
      }
    } catch (e) {
      // ignore non-URL strings
    }
  }

  if (bad.length > 0) {
    console.error('Found lockfile entries with untrusted hosts:');
    bad.forEach((b) => console.error(`${b.key}: ${b.url}`));
    process.exit(2);
  }

  console.log('Lockfile source verification passed.');
  process.exit(0);
} catch (err) {
  console.error('Failed to verify lockfile sources:', err);
  process.exit(3);
}
