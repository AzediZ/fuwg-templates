// Runs inside GitHub Actions on issue and issue-comment events.
// Publishes, updates or removes a template, commits the data, then replies on the issue.
// Everything in the issue is untrusted text: it is only ever parsed and written as JSON,
// never passed to a shell.
import { readFileSync, appendFileSync, existsSync, rmSync, writeFileSync } from 'node:fs';
import { execFileSync } from 'node:child_process';
import { categoryOf, issueToEntry, writeEntry, entryPath } from './lib.mjs';

const ROOT = process.cwd();
const event = JSON.parse(readFileSync(process.env.GITHUB_EVENT_PATH, 'utf8'));
const eventName = process.env.GITHUB_EVENT_NAME;
const [owner, repo] = process.env.GITHUB_REPOSITORY.split('/');
const API = process.env.GITHUB_API_URL || 'https://api.github.com';
const TOKEN = process.env.GITHUB_TOKEN;
const requireApproval = /^(true|1|yes|on)$/i.test(process.env.REQUIRE_APPROVAL || '');
const siteUrl = (process.env.SITE_URL || `https://${owner.toLowerCase()}.github.io/${repo}/`).replace(/\/?$/, '/');

const issue = event.issue;
const sender = event.sender?.login;
const labels = () => (issue.labels || []).map((l) => l.name.toLowerCase());

function setOutput(name, value) {
  if (process.env.GITHUB_OUTPUT) appendFileSync(process.env.GITHUB_OUTPUT, `${name}=${value}\n`);
}

async function gh(method, path, body) {
  const res = await fetch(`${API}/repos/${owner}/${repo}${path}`, {
    method,
    headers: {
      Authorization: `Bearer ${TOKEN}`,
      Accept: 'application/vnd.github+json',
      'X-GitHub-Api-Version': '2022-11-28',
      'Content-Type': 'application/json',
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  if (!res.ok) console.warn(`GitHub API ${method} ${path} -> ${res.status} ${await res.text()}`);
  return res;
}

const comment = (text) => gh('POST', `/issues/${issue.number}/comments`, { body: text });
const close = (reason = 'completed') => gh('PATCH', `/issues/${issue.number}`, { state: 'closed', state_reason: reason });
const addLabel = (name) => gh('POST', `/issues/${issue.number}/labels`, { labels: [name] });
const removeLabel = (name) => gh('DELETE', `/issues/${issue.number}/labels/${encodeURIComponent(name)}`);

function git(...args) {
  return execFileSync('git', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'inherit'] }).toString().trim();
}

function commitAndPush(message) {
  git('config', 'user.name', 'github-actions[bot]');
  git('config', 'user.email', '41898282+github-actions[bot]@users.noreply.github.com');
  git('add', '-A', 'data');
  if (!git('status', '--porcelain', 'data')) return false;
  const msgFile = `${process.env.RUNNER_TEMP || '/tmp'}/commit-message.txt`;
  writeFileSync(msgFile, message);
  git('commit', '-q', '-F', msgFile);
  for (let attempt = 1; ; attempt++) {
    try {
      git('push', '-q', 'origin', 'HEAD:main');
      return true;
    } catch (err) {
      if (attempt >= 4) throw err;
      git('pull', '-q', '--rebase', 'origin', 'main');
    }
  }
}

const isMaintainer = (association) => ['OWNER', 'MEMBER', 'COLLABORATOR'].includes(association);

// Pushes made with the workflow token don't trigger other workflows, so start the deploy by hand.
async function deploy() {
  const res = await gh('POST', '/actions/workflows/pages.yml/dispatches', { ref: event.repository?.default_branch || 'main' });
  if (res.ok) console.log('Started the Deploy site workflow.');
}

async function publish(kind) {
  const category = categoryOf(issue);
  const { entry, missing } = issueToEntry(issue, category);

  if (missing.length) {
    console.log(`Missing fields: ${missing.join(', ')}`);
    await comment(
      `Thanks for the submission! It can't go on the site yet because these fields are empty: **${missing.join(', ')}**.\n\n` +
        `Edit this issue to fill them in (the **...** menu on your first post, then **Edit**) and it will be published automatically.`,
    );
    return;
  }

  const changed = writeEntry(ROOT, entry);
  const verb = kind === 'update' ? 'Update' : 'Add';
  const pushed = changed && commitAndPush(`${verb} ${category} template: ${entry.name} (#${issue.number})`);
  if (!pushed) {
    console.log('Entry unchanged, nothing to publish.');
    return;
  }
  setOutput('changed', 'true');
  await deploy();

  const link = `${siteUrl}#t/${entry.id}`;
  if (kind === 'update') {
    await comment(`Updated. The new version will be on the site in a minute or two: ${link}`);
  } else {
    await comment(
      `Thanks! **${entry.name}** will be live on the site in a minute or two: ${link}\n\n` +
        `- To change it later, edit this issue (the **...** menu on your first post, then **Edit**). The site updates automatically.\n` +
        `- To take it down, comment \`/remove\` on this issue.`,
    );
    if (issue.state === 'open') await close();
  }
}

async function remove(by) {
  const category = categoryOf(issue);
  const path = entryPath(ROOT, { category, issue: issue.number });
  if (existsSync(path)) {
    rmSync(path);
    if (commitAndPush(`Remove ${category} template #${issue.number} (requested by ${by})`)) {
      setOutput('changed', 'true');
      await deploy();
    }
  }
  await addLabel('removed');
  await comment('Removed from the site. It will disappear in a minute or two.');
  if (issue.state === 'open') await close('not_planned');
}

async function main() {
  if (!issue || issue.pull_request) return;
  const category = categoryOf(issue);
  if (!category) {
    console.log('Not a template submission, ignoring.');
    return;
  }
  const action = event.action;
  const approved = labels().includes('approved');
  const removed = labels().includes('removed');

  if (eventName === 'issues' && action === 'opened') {
    if (requireApproval && !approved) {
      await comment('Thanks! A moderator needs to approve this before it shows on the site. You will get a reply here once it is live.');
      return;
    }
    return publish('add');
  }

  if (eventName === 'issues' && action === 'edited') {
    if (removed) return console.log('Template was removed, ignoring edit.');
    if (sender !== issue.user.login && sender !== owner) return console.log(`Edit by ${sender} is not the author, ignoring.`);
    if (requireApproval && !approved) return console.log('Waiting for approval, ignoring edit.');
    const wasPublished = existsSync(entryPath(ROOT, { category, issue: issue.number }));
    return publish(wasPublished ? 'update' : 'add');
  }

  if (eventName === 'issues' && action === 'labeled') {
    const label = event.label?.name?.toLowerCase();
    if (label === 'approved' && !removed) return publish('add');
    if (label === 'remove') return remove(sender);
    return;
  }

  if (eventName === 'issue_comment' && action === 'created') {
    const text = (event.comment?.body || '').trim().toLowerCase();
    if (!text.startsWith('/remove')) return;
    const by = event.comment.user.login;
    if (by !== issue.user.login && !isMaintainer(event.comment.author_association)) {
      await comment(`Only the person who submitted this (or a maintainer) can remove it.`);
      return;
    }
    if (removed) return;
    return remove(by);
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
