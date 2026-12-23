// Browser transcript for the studio and the self-contained file. This is
// display data only. Never restore it into the model's outgoing context.
function createStudioHistory({shared, restore, warn}) {
  const file = location.protocol === 'file:';
  const key = 'hazel.conversation.v1' + (file ? ':' + location.pathname : '');
  const limit = 200, batch = 24;
  const fresh = () => ({thread:'browser', version:0, avatar:'', turns:[]});
  let state = fresh(), writable = true, warned = false, revision = 0;
  let connected = false;
  const validId = id => Number.isSafeInteger(id) && id > 0;
  function avatar(src) {
    return typeof src === 'string' && src.length < 155000 &&
      /^data:image\/png;base64,[a-zA-Z0-9+/=]+$/.test(src) ? src : '';
  }
  function clean(row) {
    if (!row || !validId(row.id) || !validId(row.sent) || !validId(row.received) ||
        row.sent > 8e15 || row.received > 8e15 || typeof row.user !== 'string' ||
        typeof row.reply !== 'string' || !row.user || !row.reply) return null;
    return {id:row.id,sent:row.sent,received:row.received,user:row.user.slice(0,4000),
      reply:row.reply.slice(0,4000),...(row.extra === true ? {extra:true} : {})};
  }
  function unavailable() {
    writable = false;
    if (!warned) {
      warned = true;
      warn(shared ? '浏览器缓存不可用，仍可查看本机服务的记录。' :
        '浏览器未能保存记录，请允许此页面使用本地存储。');
    }
  }
  function load() {
    if (!writable) return;
    let raw;
    try { raw = localStorage.getItem(key); }
    catch (_) { unavailable(); return; }
    if (!raw) { state = fresh(); return; }
    try {
      const value = JSON.parse(raw);
      if (typeof value?.thread !== 'string' || !Array.isArray(value.turns)) throw Error();
      state = {
        thread:value.thread.slice(0,64),
        version:Number.isSafeInteger(value.version) ? value.version : 0,
        avatar:avatar(value.avatar),
        turns:value.turns.slice(-limit).map(clean).filter(Boolean)
      };
    } catch (_) {
      state = fresh();
      warn('浏览器里的聊天记录格式有误，已跳过损坏的缓存。');
    }
  }
  function save() {
    if (!writable) return;
    // Quotas vary by browser. Keep recent pairs together if storage is tight.
    let count = state.turns.length;
    for (;;) {
      const turns = count ? state.turns.slice(-count) : [];
      try {
        const data = JSON.stringify({...state,turns});
        if (data.length <= 850000) {
          localStorage.setItem(key,data);
          return;
        }
      } catch (e) {
        if (e.name !== 'QuotaExceededError') break;
      }
      if (count <= 1) break;
      count = Math.ceil(count/2);
    }
    unavailable();
  }
  function merge(turns) {
    const byId = new Map(state.turns.map(item => [item.id,item]));
    for (const v of turns) {
      const row = clean(v);
      if (row) byId.set(row.id,row);
    }
    state.turns = [...byId.values()].sort((a,b) => a.received-b.received || a.id-b.id).slice(-limit);
  }
  function remember(user,reply,sent,meta) {
    load();
    const bridgeId = shared && validId(meta?.history_id);
    if (shared && meta?.history_thread && state.thread !== meta.history_thread) {
      state = {...fresh(), thread:meta.history_thread, version:-1};
      revision++;
    }
    // A custom provider, or a failed database write, has no server cursor.
    // Its browser-only row must never move the shared pagination cursor.
    const extra = !bridgeId && shared && state.thread !== 'browser';
    const id = bridgeId ? meta.history_id : Math.max(Date.now(), ...state.turns.map(row=>row.id+1));
    merge([{id,user,reply,sent,received:Date.now(),extra}]);
    save();
  }
  function localPage(args) {
    const q = (args.query || '').toLowerCase();
    const same = state.thread === args.thread;
    const before = same && args.before, after = same && args.after;
    const found = state.turns.filter(row => (!before || row.id < before) && (!after || row.id > after)
      && (!q || row.user.toLowerCase().includes(q) || row.reply.toLowerCase().includes(q)));
    const turns = after ? found.slice(0,batch) : found.slice(-batch);
    return {ok:true,thread:state.thread,version:state.version,avatar:state.avatar,turns,
      more:found.length>batch,local:true,volatile:!writable};
  }
  async function request(profile, args) {
    const response = await fetch('/v1/conversation' + (profile ? '/profile' : ''), {
      method:'POST', mode:'same-origin', cache:'no-store', redirect:'error',
      headers:{'Content-Type':'application/json'},body:JSON.stringify(args),signal:AbortSignal.timeout(6000)
    });
    if (!response.ok) throw Error('本机记录未连接');
    const result = await response.json();
    if (!result?.ok || !Array.isArray(result.turns) || typeof result.thread !== 'string') throw Error('记录格式有误');
    return result;
  }
  function apply(page, args) {
    connected = true;
    load();
    const changed = state.thread !== page.thread;
    if (changed) {
      state = {...fresh(), thread:page.thread};
      revision++;
    }
    const original = state.turns.at(-1)?.id;
    const newAvatar = typeof page.avatar === 'string' && state.version !== page.version;
    if (typeof page.avatar === 'string') state.avatar = avatar(page.avatar);
    state.version = page.version;
    if (page.turns.length) merge(page.turns);
    if (changed || newAvatar || page.turns.length) save();
    if (changed || (!args.query && !args.before && original !== state.turns.at(-1)?.id)) restore(state.turns);
    if (!args.before) {
      const q = (args.query || '').toLowerCase();
      const extra = state.turns.filter(row => row.extra && (!q || row.user.toLowerCase().includes(q)
        || row.reply.toLowerCase().includes(q)));
      if (extra.length) {
        page.turns = page.turns.concat(extra).sort((a,b) => a.received-b.received || a.id-b.id);
        page.extra = true;
      }
    }
    return {...page,volatile:!writable};
  }
  async function page(args) {
    if (shared) {
      const token = revision;
      try {
        const result = await request(false,args);
        if (revision === token) return apply(result,args);
      } catch (_) {
        if (revision === token) connected = false;
      }
    }
    load();
    return localPage(args);
  }
  async function update(args) {
    if (shared && (connected || state.thread !== 'browser')) {
      const result = await request(true,args);
      revision++;
      return apply(result,args);
    }
    load();
    if (args.clear) {
      revision++;
      state.turns = [];
    } else {
      state.avatar = avatar(args.avatar);
      state.version++;
    }
    save();
    if (!writable) throw Error('浏览器存储不可用');
    if (args.clear) restore([]);
    return localPage({});
  }
  function bindDraft(name, field) {
    const storageKey = key + '.draft.' + name;
    try { field.value = localStorage.getItem(storageKey)?.slice(0,4000) || ''; }
    catch (_) { unavailable(); }
    function record() {
      try {
        if (field.value) localStorage.setItem(storageKey,field.value.slice(0,4000));
        else localStorage.removeItem(storageKey);
      } catch (_) { unavailable(); }
    }
    field.addEventListener('input',record);
    return record;
  }
  load();
  if (state.turns.length) restore(state.turns);
  return {
    remember, page, update, bindDraft,
    listen(refresh) {
      window.addEventListener('storage', e => {
        if (e.key !== key && e.key !== null) return;
        revision++;
        load();
        restore(state.turns);
        refresh();
      });
    },
    reconnect() {
      // Validate the thread on reload even if the conversation pop-up stays
      // closed. A clear from the desktop must also drop this browser's copy.
      if (shared && state.thread !== 'browser') void page({thread:state.thread,version:state.version});
    }
  };
}
