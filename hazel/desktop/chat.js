'use strict';

// Old turns contain text only. The voice service accepts up to 400 Unicode
// characters at once. Wait until one part ends before asking for the next.
function replySegments(text) {
  const chars = Array.from(text.trim());
  const parts = [];
  for (let i=0; i<chars.length;) {
    const limit = Math.min(i+400,chars.length);
    let end = limit;
    if (limit < chars.length) {
      while (end > i+200 && !/[。！？!?…；;，,\s]/u.test(chars[end-1])) end--;
      if (end === i+200) end = limit;
    }
    const part = chars.slice(i,end).join('').trim();
    if (part) parts.push(part);
    i = end;
  }
  return parts;
}

// One owner across the history dialog and the web sidebar. Audio stays
// with the avatar so its normal lip sync and stop controls still work.
function createReplyReader(api) {
  let current = null, sequence = 0;
  const errors = {
    offline:'请启动 03-Voice.cmd，等语音服务就绪后再试',
    busy:'请等本轮回复结束后再播放',
    singing:'请先停止唱歌，再播放这条语音',
    error:'这条语音播放失败，请重试'
  };
  function paint(button, phase) {
    const label = phase === 'loading' ? '正在准备语音，点击取消' :
      phase === 'playing' ? '停止播放' : '播放小满的语音';
    button.dataset.phase = phase;
    button.title = label;
    button.setAttribute('aria-label',label);
    button.querySelector('path').setAttribute('d',phase === 'loading' ? 'M12 3a9 9 0 1 1-9 9' :
      phase === 'playing' ? 'M6 6h12v12H6z' : 'M3 9h4l5-4v14l-5-4H3z M16 8a6 6 0 0 1 0 8 M19 5a10 10 0 0 1 0 14');
  }
  function stop(scope) {
    if (!current || (scope && !scope.contains(current.button))) return;
    const {button,id} = current;
    current = null;
    paint(button,'idle');
    api.replay({id,stop:true});
  }
  function next() {
    current.id = ++sequence;
    paint(current.button,'loading');
    api.replay({id:current.id,text:current.parts.shift()});
  }
  function progress({id,phase}) {
    if (!current || current.id !== id) return;
    if (phase === 'playing') return paint(current.button,phase);
    const {button,notify,parts} = current;
    if (phase === 'ended' && button.isConnected && parts.length) return next();
    current = null;
    paint(button,'idle');
    if (Object.hasOwn(errors,phase)) notify(errors[phase]);
  }
  function attach(row, bubble, text, notify) {
    const button = document.createElement('button');
    button.className = 'reply-voice';
    button.type = 'button';
    const icon = document.createElementNS('http://www.w3.org/2000/svg','svg');
    icon.setAttribute('viewBox','0 0 24 24');
    icon.setAttribute('aria-hidden','true');
    icon.append(document.createElementNS(icon.namespaceURI,'path'));
    button.append(icon);
    paint(button,'idle');
    button.onclick = () => {
      const same = current?.button === button;
      stop();
      if (same) return;
      const parts = replySegments(text);
      if (!parts.length) return;
      current = {button,parts,notify};
      next();
    };
    // Preserve selection and copy, including highlighted search hits.
    bubble.addEventListener('click',e => {
      if (e.detail > 1 || window.getSelection()?.toString() ||
          bubble.getRootNode().getSelection?.()?.toString()) return;
      button.click();
    });
    row.append(button);
  }
  api.onReplay?.(progress);
  return {attach,progress,stop};
}

// The browser studio and the isolated Electron room use the same DOM.
// Only the transport and the handling of the live reply differ.
function createHazelConversation(api) {
  const host = document.getElementById('hz-conversation');
  const root = host.attachShadow({mode:'open'});
  root.append(document.getElementById('hz-conversation-template').content.cloneNode(true));
  const $ = selector => root.querySelector(selector);
  const dialog = $('dialog'), log = $('#log'), messages = $('#messages'), draft = $('#compose');
  const pending = $('#pending'), me = $('#profile img'), hazel = $('.empty img').src;
  // Share one short URL across all message rows in the self-contained web page.
  // Electron reads the packaged WebP directly. Only uploaded PNGs enter user settings.
  function defaultAvatar(src) {
    const prefix = 'data:image/webp;base64,';
    if (!src.startsWith(prefix) || !Uint8Array.fromBase64) return src;
    const bytes = Uint8Array.fromBase64(src.slice(prefix.length));
    return URL.createObjectURL(new Blob([bytes], {type:'image/webp'}));
  }
  const jelly = defaultAvatar(me.src), older = $('#older'), status = $('#status'), query = $('#query');
  const shade = $('.shade'), search = $('#search'), menu = $('#options'), emojis = $('#emojis');
  const desktop = typeof api.window === 'function';
  const reader = api.reader || createReplyReader(api);
  const saveDraft = api.bindDraft?.('chat',draft) || (() => {});
  const listen = (id, callback) => { $('#'+id).onclick = callback; };
  const node = (tag, cls, text) => {
    const el = document.createElement(tag);
    if (cls) el.className = cls;
    if (text != null) el.textContent = text;
    return el;
  };
  let thread = '', version = -1, avatar = null, latest = 0, earliest = 0;
  let busy = false, reading = false, serial = 0, lastTime = 0, composing = false;
  let pinned = true, readOnly = false, writeWarning = '', browserOnly = !!api.session;
  let poll, debounce, flashTimer, changeKind, crop, drag;
  dialog.classList.toggle('desktop', desktop);
  function flash(text) {
    clearTimeout(flashTimer);
    status.textContent = text;
    flashTimer = setTimeout(() => { status.textContent = ''; }, 5000);
  }
  let voiceTimer;
  function voiceNotice(text) {
    const tip = $('#voice-notice');
    clearTimeout(voiceTimer);
    tip.textContent = text;
    tip.hidden = false;
    voiceTimer = setTimeout(() => { tip.hidden = true; },5000);
  }
  messages.addEventListener('click',e => {
    if (e.target.closest('.reply-voice')) $('#voice-notice').hidden = true;
  },true);
  function connection(ok, text = '', offline = false) {
    readOnly = offline;
    if (offline) text = '只读浏览 · 启动 02-Chat.cmd 后可继续聊天';
    else if (!text && writeWarning) text = writeWarning;
    draft.placeholder = offline ? '对话服务未启动' : '和小满说点什么…';
    $('#change').disabled = $('#reset').disabled = $('#clear').disabled = offline;
    refreshDraft();
    const state = $('#connection');
    state.classList.toggle('ready', ok && !api.session && !offline && !text);
    state.title = api.session ? '本浏览器记录' : offline ? '本机只读记录' : ok ? '已连接本机记录' : '本机记录未连接';
    const tip = $('#notice');
    tip.hidden = ok && !api.session && !text;
    $('#notice span').textContent = text || (api.session ? '最近的对话保存在此浏览器' : '');
    $('#retry').hidden = ok || api.session;
    $('#local').hidden = !api.session;
  }
  function setAvatar(src) {
    const next = typeof src === 'string' && src.startsWith('data:image/png;base64,') ? src : '';
    if (next === avatar) return;
    avatar = next;
    root.querySelectorAll('img.self').forEach(img => {
      img.src = avatar || jelly;
      img.alt = avatar ? '我的头像' : '绿冻';
      img.classList.toggle('jelly', !avatar);
    });
    $('#reset').hidden = !avatar;
  }
  function timeLabel(stamp) {
    const date = new Date(stamp), now = new Date();
    const short = d => [d.getHours(),d.getMinutes()].map(n => String(n).padStart(2,'0')).join(':');
    if (date.toDateString() === now.toDateString()) return short(date);
    const year = date.getFullYear() === now.getFullYear() ? '' : date.getFullYear()+'年';
    now.setDate(now.getDate()-1);
    return (date.toDateString() === now.toDateString() ? '昨天' :
      year+(date.getMonth()+1)+'月'+date.getDate()+'日')+' '+short(date);
  }
  function stamp(ms) {
    const t = node('time','',timeLabel(ms));
    t.dateTime = new Date(ms).toISOString();
    return t;
  }
  function bubble(mine, text, ms) {
    const row = node('div',mine?'row mine':'row');
    const face = node(mine?'button':'div','face');
    if (mine) {
      face.title = '更换我的头像';
      face.setAttribute('aria-label','更换我的头像');
      face.onclick = choose;
      face.append(me.cloneNode());
    } else {
      const img = node('img');
      img.src = hazel;
      img.alt = '灰泽满';
      face.append(img);
    }
    const content = node('div','bubble');
    content.dir = 'auto';
    content.title = timeLabel(ms);
    const keyword = query.value.trim();
    // Treat both the conversation and the search term as literal text.
    const start = keyword ? text.toLowerCase().indexOf(keyword.toLowerCase()) : -1;
    if (start < 0) content.textContent = text;
    else content.append(text.slice(0,start),node('mark','',text.slice(start,start+keyword.length)),text.slice(start+keyword.length));
    row.append(face,content);
    if (!mine) reader.attach(row,content,text,voiceNotice);
    return row;
  }
  function turn(item, previous) {
    const block = node('div','turn');
    block.dataset.id = item.id;
    block.dataset.time = item.sent;
    if (!previous || item.sent - previous >= 300000 || query.value.trim()) block.append(stamp(item.sent));
    block.append(bubble(true,item.user,item.sent),bubble(false,item.reply,item.received));
    return block;
  }
  function isBottom() { return log.scrollHeight - log.clientHeight - log.scrollTop < 58; }
  function end() { pinned = true; log.scrollTop = log.scrollHeight; $('#bottom').hidden = true; }
  // A resize can change the wrapping of every single message. Keep the
  // latest reply visible without pulling a reader away from older turns.
  new ResizeObserver(() => {
    if (!dialog.open) return;
    if (pinned) end();
    else $('#bottom').hidden = isBottom();
  }).observe(log);
  function showEmpty() {
    const empty = $('.empty');
    empty.hidden = !!(messages.childElementCount || pending.childElementCount);
    const searching = !!query.value.trim();
    $('.empty img').hidden = $('.empty strong').hidden = searching;
    $('.empty span').textContent = searching ? '没有找到相关消息' : '还没有聊天记录';
  }
  function display(page, mode) {
    if (page.thread !== thread) mode = 'new';
    const wasBottom = isBottom(), height = log.scrollHeight, y = log.scrollTop;
    thread = page.thread;
    version = page.version;
    if (typeof page.avatar === 'string') setAvatar(page.avatar);
    if (mode === 'new') {
      reader.stop(messages);
      messages.replaceChildren();
      latest = earliest = lastTime = 0;
    }
    if (mode !== 'after') older.hidden = !page.more;
    let previous = mode === 'after' ? lastTime : 0;
    const chunk = document.createDocumentFragment();
    for (const item of page.turns) {
      if (item.extra && messages.querySelector('[data-id="'+item.id+'"]')) continue;
      chunk.append(turn(item,previous));
      if (item.extra) { previous = item.received; continue; }
      if (!earliest || item.id < earliest) earliest = item.id;
      if (item.id > latest) { latest = item.id; lastTime = item.received; }
      previous = item.received;
    }
    if (mode === 'before') {
      const first = messages.firstElementChild;
      if (first && previous && +first.dataset.time - previous < 300000 && !query.value.trim())
        first.querySelector('time')?.remove();
      messages.prepend(chunk);
      log.scrollTop = y + log.scrollHeight - height;
    } else {
      messages.append(chunk);
      if (mode === 'new' || wasBottom || busy) end();
    }
    showEmpty();
  }
  async function read(mode = 'new') {
    if (!dialog.open) return false;
    const token = ++serial;
    const args = {thread, version, query:query.value.trim()};
    if (mode === 'after' && latest) args.after = latest;
    else if (mode === 'before' && earliest) args.before = earliest;
    else mode = 'new';
    reading = true;
    try {
      const page = await api.page(args);
      if (token !== serial || !dialog.open) return false;
      if (!page?.ok) throw Error('unavailable');
      browserOnly = !!page.local && page.thread === 'browser';
      const hint = page.volatile ? '浏览器无法保存，刷新后可能丢失记录' :
        page.local && !api.session ? '未连接共享记录，正在显示浏览器缓存' :
        page.extra ? '部分消息仅保存在此浏览器' : '';
      connection(true,hint,!!page.readonly);
      display(page,mode);
      return true;
    } catch (_) {
      if (token === serial) {
        connection(false,'无法读取记录，请检查本机 02-Chat 服务');
        if (!messages.childElementCount && !pending.childElementCount) {
          showEmpty();
          $('.empty span').textContent = '聊天记录暂时不可用';
        }
      }
      return false;
    } finally {
      if (token === serial) reading = false;
    }
  }
  function sync() {
    if (dialog.open && !document.hidden && !busy && !reading && !query.value && shade.hidden)
      void read('after');
  }
  log.onscroll = () => {
    pinned = isBottom();
    $('#bottom').hidden = pinned;
    if (log.scrollTop < 35 && !older.hidden && !reading && !busy) void read('before');
  };
  listen('older', () => { if (!reading && !busy) void read('before'); });
  listen('bottom', end);
  listen('retry', () => { writeWarning = ''; void read(); });
  function refreshDraft() {
    $('#send').disabled = busy || readOnly || !draft.value.trim();
    $('#count').textContent = draft.value.length > 320 ? draft.value.length+'/400' : '';
  }
  function sending(text) {
    pending.replaceChildren(bubble(true,text,Date.now()),node('div','typing','对方正在输入…'));
    showEmpty();
    end();
  }
  async function send() {
    const text = draft.value.trim();
    if (!text || busy || composing) return;
    if (readOnly) { flash('请启动 02-Chat.cmd'); return; }
    reader.stop();
    busy = true;
    serial++;
    reading = false;
    clearTimeout(debounce);
    pop();
    draft.value = '';
    refreshDraft();
    draft.focus();
    sending(text);
    try {
      const reply = await api.send(text);
      if (!reply?.ok) throw Error(reply?.error || '发送失败，请检查 02-Chat 服务');
      pending.replaceChildren();
      if (reply.command) { flash(reply.text || '已切换表情'); return; }
      if (reply.historyId || api.session || api.bindDraft) {
        writeWarning = '';
        if (await read('after')) return;
      }
      // An older or read-only bridge can still answer. Never invent success
      // or retry the model call because only the transcript write failed.
      const now = Date.now();
      messages.append(turn({id:'',sent:now,received:now,user:text,reply:reply.text},lastTime));
      writeWarning = reply.historyId ? '记录同步失败，消息已发送' : '本轮未保存，请检查服务版本和目录权限';
      connection(false,writeWarning);
      end();
    } catch (err) {
      pending.replaceChildren();
      if (!draft.value) draft.value = text;
      else {
        const again = node('button','typing','放回未发送的消息');
        again.onclick = () => {
          if (draft.value) { flash('请先处理当前草稿'); return; }
          draft.value = text; saveDraft(); refreshDraft(); pending.replaceChildren(); draft.focus();
        };
        pending.append(again);
      }
      flash(err.message || '发送失败');
    } finally {
      busy = false;
      saveDraft();
      refreshDraft();
      showEmpty();
    }
  }
  draft.oninput = refreshDraft;
  draft.oncompositionstart = () => { composing = true; };
  draft.oncompositionend = () => { composing = false; };
  draft.onkeydown = e => {
    if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.keyCode !== 229 && !composing) {
      e.preventDefault();
      if (!e.repeat) void send();
    }
  };
  listen('send', send);

  function pop(target) {
    for (const [panel, button] of [[menu,$('#more')],[emojis,$('#smile')]]) {
      panel.hidden = target !== panel || !panel.hidden;
      button.setAttribute('aria-expanded',String(!panel.hidden));
    }
  }
  listen('more', () => pop(menu));
  listen('smile', () => pop(emojis));
  for (const [emoji, name] of [
    ['😊','微笑'], ['🥰','喜欢'], ['😆','大笑'], ['😅','流汗黄豆'], ['🥺','委屈'], ['😭','大哭'], ['😳','脸红'],
    ['😎','墨镜'], ['🤔','思考'], ['😴','困了'], ['🙌','欢呼'], ['🫶','比心'], ['👍','赞'], ['🌸','樱花'],
    ['🍒','樱桃'], ['🍮','布丁'], ['🦝','浣熊'], ['🎵','音符'], ['💚','绿心']
  ]) {
    const btn = node('button','',emoji);
    btn.title = name;
    btn.setAttribute('aria-label', name);
    btn.onclick = () => {
      if (draft.value.length - draft.selectionEnd + draft.selectionStart + emoji.length <= draft.maxLength)
        draft.setRangeText(emoji,draft.selectionStart,draft.selectionEnd,'end');
      pop(); saveDraft(); refreshDraft(); draft.focus();
    };
    emojis.append(btn);
  }
  dialog.addEventListener('pointerdown', e => {
    if (!e.target.closest('#options,#more,#smile,#emojis')) pop();
    if (e.target === dialog && !desktop && shade.hidden) {
      const b = dialog.getBoundingClientRect();
      if (e.clientX < b.left || e.clientX > b.right || e.clientY < b.top || e.clientY > b.bottom) close();
    }
  });
  function toggleSearch(open) {
    if (busy) return;
    pop();
    search.hidden = !open;
    $('#composer').hidden = open;
    $('#find').setAttribute('aria-expanded',String(open));
    if (open) { query.focus(); query.select(); }
    else {
      clearTimeout(debounce);
      query.value = '';
      draft.focus();
      void read();
    }
  }
  listen('find', () => toggleSearch(search.hidden));
  listen('cancel-find', () => toggleSearch(false));
  query.oninput = () => {
    serial++;
    clearTimeout(debounce);
    debounce = setTimeout(() => read(),180);
  };

  // Decode only selected raster files. Drag and zoom the preview locally,
  // then send only the flattened 160 px square, never a source path or EXIF.
  const file = $('#upload'), preview = $('canvas'), scale = $('#scale');
  function choose() {
    pop();
    if (readOnly) { flash('修改头像请先启动 02-Chat.cmd'); return; }
    if (busy) { flash('请等待本轮回复'); return; }
    file.value = '';
    file.click();
  }
  function paint() {
    if (!crop) return;
    const {bitmap} = crop, side = preview.width;
    const ratio = side / Math.min(bitmap.width,bitmap.height) * +scale.value;
    const w = bitmap.width*ratio, h = bitmap.height*ratio;
    crop.x = Math.min((w-side)/2,Math.max((side-w)/2,crop.x));
    crop.y = Math.min((h-side)/2,Math.max((side-h)/2,crop.y));
    const ctx = preview.getContext('2d');
    ctx.fillStyle = '#f0f3ef';
    ctx.fillRect(0,0,side,side);
    ctx.imageSmoothingQuality = 'high';
    ctx.drawImage(bitmap,(side-w)/2+crop.x,(side-h)/2+crop.y,w,h);
  }
  function showChange(kind) {
    pop();
    if (busy) { flash('请等待本轮回复'); return; }
    changeKind = kind;
    const clear = kind === 'clear', edit = kind === 'avatar';
    $('#heading').textContent = clear ? '清空聊天记录？' : edit ? '更换我的头像' : '恢复绿冻头像？';
    $('#confirm').textContent = clear ? (browserOnly ? '此页面在本浏览器中保存的对话将被清空，无法撤销。本机服务的记录不会改变。' :
      '桌宠和本机网页里的聊天记录将一起清空，无法撤销。小满记住的称呼和偏好会保留。') :
      edit ? '' : '将删除自定义头像，换回默认绿冻。';
    $('#editor').hidden = !edit;
    $('#save').textContent = clear ? '清空' : edit ? '保存' : '恢复';
    $('#save').classList.toggle('danger',clear);
    shade.hidden = false;
    for (const el of dialog.children) if (el !== shade) el.inert = true;
    $('#cancel').focus();
  }
  function dismiss() {
    shade.hidden = true;
    for (const el of dialog.children) el.inert = false;
    crop?.bitmap.close();
    crop = drag = null;
    preview.getContext('2d').clearRect(0,0,preview.width,preview.height);
    (search.hidden?draft:query).focus();
  }
  file.onchange = async () => {
    const image = file.files[0];
    if (!image) return;
    if (!['image/jpeg','image/png','image/webp'].includes(image.type) || image.size > 8*1024*1024) {
      flash('请选择 8 MB 内的 JPG、PNG 或 WebP'); return;
    }
    try {
      const bitmap = await createImageBitmap(image);
      if (!dialog.open || busy || !shade.hidden || bitmap.width * bitmap.height > 36000000) {
        bitmap.close();
        if (dialog.open) flash('请选择尺寸较小的图片');
        return;
      }
      crop = {bitmap,x:0,y:0};
      scale.value = '1';
      showChange('avatar');
      paint();
    } catch (_) { flash('图片无法读取，请换一张'); }
    finally { file.value = ''; }
  };
  scale.oninput = paint;
  preview.onpointerdown = e => {
    if (!crop) return;
    preview.setPointerCapture(e.pointerId);
    drag = {x:e.clientX,y:e.clientY,px:crop.x,py:crop.y};
  };
  preview.onpointermove = e => {
    if (!drag || !crop) return;
    const ratio = preview.width/preview.clientWidth;
    crop.x = drag.px + (e.clientX-drag.x)*ratio;
    crop.y = drag.py + (e.clientY-drag.y)*ratio;
    paint();
  };
  preview.onlostpointercapture = () => { drag = null; };
  preview.onkeydown = e => {
    const step = {ArrowUp:[0,-5],ArrowDown:[0,5],ArrowLeft:[-5,0],ArrowRight:[5,0]}[e.key];
    if (!crop || !step) return;
    e.preventDefault();
    crop.x += step[0]; crop.y += step[1]; paint();
  };
  listen('profile',choose);
  listen('change',choose);
  listen('clear',() => showChange('clear'));
  listen('reset',() => showChange('reset'));
  listen('cancel',dismiss);
  listen('save',async () => {
    const payload = {thread};
    if (changeKind === 'clear') {
      reader.stop();
      payload.clear = true;
    }
    else if (changeKind === 'reset') payload.avatar = '';
    else {
      const thumbnail = document.createElement('canvas');
      thumbnail.width = thumbnail.height = 160;
      thumbnail.getContext('2d').drawImage(preview,0,0,160,160);
      payload.avatar = thumbnail.toDataURL('image/png');
    }
    $('#save').disabled = $('#cancel').disabled = true;
    ++serial;
    try {
      const page = await api.update(payload);
      if (!page?.ok) throw Error('update');
      dismiss();
      connection(true);
      if (payload.clear || page.thread !== thread) {
        query.value = '';
        search.hidden = true;
        $('#find').setAttribute('aria-expanded','false');
        $('#composer').hidden = false;
        pending.replaceChildren();
        writeWarning = '';
        display(page,'new');
        draft.focus();
      } else {
        version = page.version;
        setAvatar(page.avatar);
      }
    } catch (_) {
      $('#confirm').textContent = api.session ? '浏览器无法保存，请检查网站存储权限。' : '未能保存，请确认本机服务已启动，关闭后重试。';
    } finally {
      $('#save').disabled = $('#cancel').disabled = reading = false;
    }
  });

  function close() {
    if (!shade.hidden) { if (!$('#cancel').disabled) dismiss(); return; }
    if (!menu.hidden || !emojis.hidden) { pop(); return; }
    if (!search.hidden) { toggleSearch(false); return; }
    reader.stop(messages);
    clearTimeout(voiceTimer);
    $('#voice-notice').hidden = true;
    clearInterval(poll);
    clearTimeout(debounce);
    serial++;
    reading = false;
    if (desktop) api.window('close');
    else dialog.close();
  }
  listen('close',close);
  listen('mini',() => api.window('minimize'));
  listen('maximize',() => api.window('maximize'));
  dialog.oncancel = e => { e.preventDefault(); close(); };
  dialog.onkeydown = e => {
    e.stopPropagation();
    if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'f' && shade.hidden) {
      e.preventDefault(); toggleSearch(true);
    }
  };
  dialog.onkeyup = e => e.stopPropagation();
  function open() {
    if (dialog.open) { draft.focus(); return; }
    dialog.showModal();
    draft.focus();
    end();
    void read();
    if (!api.session) poll = setInterval(sync,3500);
  }
  setAvatar('');
  refreshDraft();
  api.onRefresh?.(sync);
  window.addEventListener('focus',sync);
  document.addEventListener('visibilitychange',sync);
  if (desktop) open();
  function reload() {
    if (dialog.open && !busy && shade.hidden) void read();
  }
  return {open,refresh:sync,reload};
}

if (window.petConversation) createHazelConversation(window.petConversation);
