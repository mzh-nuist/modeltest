import {pathToFileURL} from 'node:url';

const [source] = process.argv.slice(2);
const waiting = new Map();
const sessions = new Map();
let submission;
let sequence = 0;

const send = message => process.send(message);
function storageCall(store, method, args) {
  return new Promise((resolve, reject) => {
    const id = ++sequence;
    waiting.set(id, {resolve, reject});
    send({kind: 'storage', id, store, method, args});
  });
}

process.on('message', async message => {
  if (message.kind === 'storageResult') {
    const pending = waiting.get(message.id);
    if (!pending) return;
    waiting.delete(message.id);
    if (message.ok) pending.resolve(message.value);
    else pending.reject(Error(message.error));
    return;
  }

  if (message.kind !== 'call') return;
  try {
    const args = message.args;
    let value;
    if (message.method === 'init') {
      submission = await import(pathToFileURL(source));
      if (typeof submission[args[0]] !== 'function') throw Error('没有导出题目规定的函数');
    } else if (message.method === 'open') {
      const [storeId] = args;
      const storage = {
        read: () => storageCall(storeId, 'read', []),
        commit: (revision, data) => storageCall(storeId, 'commit', [revision, data]),
      };
      value = ++sequence;
      sessions.set(value, await submission.open(storage));
    } else if (message.method === 'pose') {
      value = await submission.pose(args[0]);
    } else {
      const [sessionId, ...parameters] = args;
      value = await sessions.get(sessionId)[message.method](...parameters);
    }
    send({kind: 'result', id: message.id, ok: true, value});
  } catch (error) {
    send({kind: 'result', id: message.id, ok: false, error: String(error?.message ?? error).slice(0, 160)});
  }
});
