#!/usr/bin/env node
// preflight-fingerprint.mjs — Issue #234
//
// Compute the development-preflight request fingerprint for an Issue/PR
// exactly the way the publish step does (scripts/development-preflight-publish.mjs,
// requestFingerprint): sha256 over the UTF-8 bytes of
// JSON.stringify([title || '', body || '']), hex encoded. The result is
// compared with the request_sha256 published in the bot result comment
// (development-preflight-result:v1), so a chat can verify by itself that
// the current title/body still match a recorded preflight pass.
//
// Usage:
//   node scripts/preflight-fingerprint.mjs --self-test
//   node scripts/preflight-fingerprint.mjs --file issue.json
//     issue.json: {"title": "...", "body": "...", "request_sha256": "..."?}
//     Without request_sha256 the fingerprint is only printed.
//   node scripts/preflight-fingerprint.mjs --issue 234 [--repo owner/name]
//     Fetches the issue and its bot result comment from the GitHub API.
//     Uses GITHUB_TOKEN (or GH_TOKEN) from the environment when set.
//     Default repo: miyazaki1016/misaki.
//
// Exit codes: 0 = match (or self-test passed, or fingerprint printed),
// 1 = mismatch or self-test failed, 2 = usage / fetch / parse error.
import {createHash} from 'node:crypto';
import {readFileSync} from 'node:fs';
import {dirname, join} from 'node:path';
import {fileURLToPath} from 'node:url';

export function requestFingerprint(title, body) {
  return createHash('sha256').update(JSON.stringify([title || '', body || ''])).digest('hex');
}

function report(computed, expected, label) {
  console.log(`${label}: ${computed}`);
  if (expected === undefined || expected === null) return 0;
  console.log(`request_sha256 (bot result): ${expected}`);
  if (computed === expected) {
    console.log('MATCH: the current title/body are the ones the recorded pass covers.');
    return 0;
  }
  console.log('MISMATCH: the title/body differ from the recorded pass. Do not reuse it; split the cause (body edited after the run / wrong issue or run / formatting difference in the computation) before starting case work.');
  return 1;
}

function selfTest() {
  const here = dirname(fileURLToPath(import.meta.url));
  const fixture = JSON.parse(readFileSync(join(here, 'preflight-fingerprint.fixture.json'), 'utf8'));
  const computed = requestFingerprint(fixture.title, fixture.body);
  console.log(`fixture source: ${fixture.source}`);
  const code = report(computed, fixture.expected_sha256, 'computed fingerprint');
  console.log(code === 0 ? 'SELF-TEST PASSED' : 'SELF-TEST FAILED');
  return code;
}

async function fetchIssue(repo, number) {
  const token = process.env.GITHUB_TOKEN || process.env.GH_TOKEN;
  const headers = {'accept': 'application/vnd.github+json', 'user-agent': 'preflight-fingerprint'};
  if (token) headers.authorization = `Bearer ${token}`;
  const base = `https://api.github.com/repos/${repo}`;
  const issueRes = await fetch(`${base}/issues/${number}`, {headers});
  if (!issueRes.ok) throw new Error(`issue fetch failed: ${issueRes.status} ${issueRes.statusText}`);
  const issue = await issueRes.json();
  let expected;
  let page = 1;
  for (;;) {
    const res = await fetch(`${base}/issues/${number}/comments?per_page=100&page=${page}`, {headers});
    if (!res.ok) throw new Error(`comments fetch failed: ${res.status} ${res.statusText}`);
    const comments = await res.json();
    for (const c of comments) {
      // Only the bot's own result comment counts; a marker-shaped text in a
      // human comment must never be treated as a preflight result.
      if ((c.user || {}).login !== 'github-actions[bot]') continue;
      const m = /<!-- development-preflight-result:v1\s*\n(\{[\s\S]*?\})\s*\n-->/.exec(c.body || '');
      if (m) {
        try { expected = JSON.parse(m[1]).request_sha256; } catch { /* keep looking */ }
      }
    }
    if (comments.length < 100) break;
    page += 1;
  }
  return {title: issue.title, body: issue.body, request_sha256: expected};
}

async function main() {
  const args = process.argv.slice(2);
  if (args.includes('--self-test')) return selfTest();
  const fileIdx = args.indexOf('--file');
  if (fileIdx >= 0) {
    const data = JSON.parse(readFileSync(args[fileIdx + 1], 'utf8'));
    return report(requestFingerprint(data.title, data.body), data.request_sha256, 'computed fingerprint');
  }
  const issueIdx = args.indexOf('--issue');
  if (issueIdx >= 0) {
    const repoIdx = args.indexOf('--repo');
    const repo = repoIdx >= 0 ? args[repoIdx + 1] : 'miyazaki1016/misaki';
    const data = await fetchIssue(repo, args[issueIdx + 1]);
    if (!data.request_sha256) {
      console.log('No bot preflight result comment found on that issue; printing the fingerprint only.');
    }
    return report(requestFingerprint(data.title, data.body), data.request_sha256, 'computed fingerprint');
  }
  console.error('Usage: --self-test | --file issue.json | --issue <number> [--repo owner/name]');
  return 2;
}

main().then(
  (code) => { process.exitCode = code; },
  (err) => { console.error(`ERROR: ${err.message}`); process.exitCode = 2; },
);
