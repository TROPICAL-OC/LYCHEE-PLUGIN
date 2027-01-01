// SNS 미리보기 플러그인(화면)
// - 공유 창의 'SNS 미리보기': 공개 링크의 미리보기 방식(기본값·이미지형·발췌형)
// - 리치 본체의 [이미지로 공유] 화면에 [SNS 미리보기로] 단추를 더합니다(share.imageAction). 글쓴이가 꾸민 모양을 그대로 카드에 씁니다
// - 발췌형 카드는 글쓴이의 브라우저가 그려서 올립니다(공개 링크를 켤 때, 글을 고친 뒤 공유 창을 열 때)
// - 설정 → 플러그인: 사이트 기본 방식과 카드 색
lychee.plugin('og-preview', api => {
  const MODE_NAME = { image: '이미지형', excerpt: '발췌형' };
  const esc = api.esc;
  const busy = new Set(); // 카드를 그리는 중인 글
  /** 이 글의 미리보기에 카드가 필요한지(이미지형이어도 사진이 없거나 열람 주의 글이면 카드) */
  const needsCard = (post, mode) => {
    const t = api.postText(post);
    return mode === 'excerpt' || !(post.media && post.media.length) || !!t.cw;
  };

  const absUrl = u => { try { return new URL(u, location.href).href; } catch (e) { return ''; } };
  const loadImg = url => (url ? api.loadImage(url).catch(() => null) : Promise.resolve(null));

  // ── 문장 나누기·고르기 ──
  /** 본문을 문장으로: [{ t, p(문단 번호) }] */
  function sentences(text) {
    const out = [];
    String(text || '').replace(/\r/g, '').split(/\n+/).forEach((para, pi) => {
      const re = /[^.!?…。]+(?:[.!?…。]+["”’」』)\]]*)?|[.!?…。]+["”’」』)\]]*/g;
      let m;
      while ((m = re.exec(para))) {
        const t = m[0].replace(/\s+/g, ' ').trim();
        if (t) out.push({ t, p: pi });
      }
    });
    return out;
  }
  /** 고른 문장 잇기: 같은 문단은 띄어 쓰고, 문단이 바뀌면 줄을 바꾸고, 건너뛴 곳은 (…) */
  function compose(list, sel) {
    let s = '', prev = -1;
    sel.slice().sort((a, b) => a - b).forEach(i => {
      const it = list[i];
      if (!it) return;
      if (prev < 0) s = it.t;
      else if (i === prev + 1) s += (list[prev].p === it.p ? ' ' : '\n') + it.t;
      else s += ' (…) ' + it.t;
      prev = i;
    });
    return s;
  }
  /** 처음부터 n자 안쪽까지의 문장(적어도 한 문장) */
  function firstSel(list, n) {
    const sel = [];
    let len = 0;
    for (let i = 0; i < list.length; i++) {
      if (sel.length && len + list[i].t.length > n) break;
      sel.push(i);
      len += list[i].t.length + 1;
    }
    return sel;
  }
  /** 저장해 둔 발췌가 지금 글에도 그대로 있는지(글을 고쳐 없어진 문장이 있으면 처음 문장들로) */
  function quoteStillThere(quote, text) {
    const flat = String(text || '').replace(/\s+/g, ' ');
    return !!quote && quote.split(/\s*\(…\)\s*|\n/).every(part => !part.trim() || flat.includes(part.replace(/\s+/g, ' ').trim()));
  }

  // ── SNS 미리보기 카드(발췌형) ──
  /** 카드 그림판. st: 이 링크의 상태({ cfg, design }) */
  async function drawCard(post, st) {
    const t = api.postText(post);
    const cfg = st.cfg, d = st.design;
    const card = async o => (await api.shareImageCard(Object.assign({ post, ratio: 'wide' }, o))).cv;
    const list = sentences(t.text);
    if (d && !t.cw) {
      // 글쓴이가 [이미지로 공유] 화면에서 꾸민 모양
      const quote = quoteStillThere(d.quote, t.text) ? d.quote : compose(list, firstSel(list, 140));
      let bg = { color: d.bg.kind === 'char' ? (api.persona(post.userId, post.au).color || cfg.bg) : d.bg.color };
      if (d.bg.kind === 'media' && post.media && post.media[d.bg.i]) {
        const img = await loadImg(absUrl(api.mediaUrl(post.media[d.bg.i])));
        if (img) bg = { img };
      }
      return card({ quote, bg, font: d.font, size: d.size, align: d.align, show: d.show });
    }
    if (t.cw) return card({ quote: t.cw, label: '열람 주의', bg: { color: cfg.bg }, ink: cfg.ink });
    if (!t.text.trim()) {
      const img = post.media && post.media[0] ? await loadImg(absUrl(api.mediaUrl(post.media[0]))) : null;
      return card({ quote: `사진 ${(post.media || []).length}장`, bg: img ? { img } : { color: cfg.bg }, ink: img ? '' : cfg.ink });
    }
    return card({ quote: compose(list, firstSel(list, 140)), bg: { color: cfg.bg }, ink: cfg.ink });
  }
  /** 올릴 파일: PNG(글자가 또렷함), 너무 크면 JPEG로 */
  async function cardData(cv) {
    const png = cv.toDataURL('image/png');
    if (png.length < 600 * 1024) return png;
    return cv.toDataURL('image/jpeg', 0.9);
  }

  // ── 공유 창 ──
  function thumbHTML(post, st, mode) {
    const t = api.postText(post);
    if (!needsCard(post, mode)) {
      return `<img class="ogp-thumb" alt="" src="${esc(api.mediaUrl(post.media[0]))}">`;
    }
    if (st.card && st.fresh) return `<img class="ogp-thumb" alt="" src="${esc(st.card)}">`;
    return `<div class="ogp-thumb ogp-empty">${t.cw ? '열람 주의' : '카드'}</div>`;
  }
  function hint(post, st, mode, mine, err) {
    if (err) return `카드를 만들지 못했습니다. ${esc(err)}`;
    const t = api.postText(post);
    if (!needsCard(post, mode)) return '글의 첫 사진이 미리보기로 표시됩니다.';
    const why = mode === 'image' ? (t.cw ? '열람 주의 글이라 사진 대신 ' : '사진이 없는 글이라 ') : '';
    if (busy.has(post.id)) return '미리보기 카드를 만드는 중입니다…';
    if (st.card && st.fresh) {
      if (st.design && !t.cw) return why + '이미지로 공유에서 꾸민 카드가 표시됩니다.';
      return why + (t.cw ? '경고 문구와 글쓴이를 담은 카드가 표시됩니다.' : '본문 앞부분과 글쓴이를 담은 카드가 표시됩니다.');
    }
    return mine ? '카드를 아직 만들지 않았습니다.' : '글쓴이가 이 공유 창을 열면 카드가 만들어집니다. 그 전에는 글쓴이 프로필 사진이 작게 표시됩니다.';
  }
  function paint(box, post, st, mine, err) {
    const mode = st.mode || st.cfg.mode;
    box.innerHTML = `<div class="ogp">
      <p class="ogp-head">SNS 미리보기</p>
      <div class="ogp-row">
        ${thumbHTML(post, st, mode)}
        <div class="ogp-side">
          ${mine ? `<label class="ogp-mode"><span>방식</span><select data-ogp-mode aria-label="미리보기 방식">
              <option value=""${st.mode ? '' : ' selected'}>기본값(${MODE_NAME[st.cfg.mode]})</option>
              <option value="image"${st.mode === 'image' ? ' selected' : ''}>이미지형</option>
              <option value="excerpt"${st.mode === 'excerpt' ? ' selected' : ''}>발췌형</option>
            </select></label>` : `<p class="ogp-mode">방식: ${MODE_NAME[mode]}</p>`}
          <p class="hint-line" data-ogp-hint>${hint(post, st, mode, mine, err)}</p>
          ${mine && needsCard(post, mode) && !busy.has(post.id) && (err || st.card) ? `<div class="ogp-links"><button type="button" class="link-btn" data-ogp-redo>카드 다시 만들기</button>${st.design ? '<button type="button" class="link-btn" data-ogp-reset>기본 카드로</button>' : ''}</div>` : ''}
        </div>
      </div>
    </div>`;
    const sel = box.querySelector('[data-ogp-mode]');
    if (sel) sel.addEventListener('change', async () => {
      sel.disabled = true;
      try { await show(box, post, mine, await api.call('setMode', post.id, sel.value)); } catch (e) { api.toast(api.errMsg(e)); sel.disabled = false; }
    });
    const redo = box.querySelector('[data-ogp-redo]');
    if (redo) redo.addEventListener('click', () => make(box, post, mine, st));
    const reset = box.querySelector('[data-ogp-reset]');
    if (reset) reset.addEventListener('click', () => make(box, post, mine, Object.assign({}, st, { design: null }), true));
  }
  /** 카드 그려 올리기. reset: 꾸민 모양을 지우고 기본 카드로 */
  async function make(box, post, mine, st, reset) {
    if (busy.has(post.id)) return;
    busy.add(post.id);
    paint(box, post, st, mine);
    let err = '';
    try {
      const cv = await drawCard(post, st);
      st = await api.call('saveCard', post.id, await cardData(cv), reset ? 'reset' : null);
    } catch (e) { err = api.errMsg(e); }
    busy.delete(post.id);
    if (box.isConnected) paint(box, post, st, mine, err);
  }
  /** 상태를 받아 그리고, 글쓴이면 필요한 카드를 만듭니다 */
  async function show(box, post, mine, st) {
    const mode = st.mode || st.cfg.mode;
    paint(box, post, st, mine);
    if (mine && needsCard(post, mode) && !(st.card && st.fresh)) await make(box, post, mine, st);
  }

  return {
    share: {
      /** ctx: { post, mine, change: 'on' | 'off' | '' } */
      async render(box, ctx) {
        const post = ctx.post;
        if (!post.pub) {
          box.innerHTML = '';
          if (ctx.change === 'off' && ctx.mine) api.call('dropCard', post.id).catch(() => { /* 다음에 켤 때 새로 만듦 */ });
          return;
        }
        box.innerHTML = '<p class="hint-line">SNS 미리보기를 불러오는 중…</p>';
        try { await show(box, post, ctx.mine, await api.call('get', post.id)); } catch (e) { box.innerHTML = `<p class="hint-line">${esc(api.errMsg(e))}</p>`; }
      },
      /** 본체의 [이미지로 공유] 화면에 더하는 단추: 꾸민 모양을 이 링크의 카드로(글쓴이만) */
      imageAction({ post, mine }) {
        if (!mine) return null;
        return {
          label: 'SNS 미리보기로', disabled: !post.pub,
          title: post.pub ? '공개 링크를 SNS에 올렸을 때 보이는 미리보기를 이 모양으로' : '공개 링크를 켜면 SNS 미리보기 카드로도 쓸 수 있습니다',
          async run(cv, design) {
            try {
              await api.call('saveCard', post.id, await cardData(cv), design);
              api.toast('SNS 미리보기 카드를 이 모양으로 바꿨습니다.');
              api.postAction('share', post.id); // 공유 창으로 돌아가 바뀐 카드를 보여 줌
            } catch (ex) { api.toast(api.errMsg(ex)); }
          },
        };
      },
    },
    settings: {
      async render(box) {
        box.innerHTML = '<p class="hint-line">불러오는 중…</p>';
        let cfg;
        try { cfg = await api.call('getCfg'); } catch (e) { box.innerHTML = `<p class="hint-line">${esc(api.errMsg(e))}</p>`; return; }
        box.innerHTML = `<form class="ogp-set" novalidate>
          <p class="ogp-head">기본 방식</p>
          <div class="ogp-modes">
            <label class="check"><input type="radio" name="mode" value="image"${cfg.mode === 'image' ? ' checked' : ''}><span>이미지형 <small>글의 첫 사진(사진이 없으면 발췌형)</small></span></label>
            <label class="check"><input type="radio" name="mode" value="excerpt"${cfg.mode === 'excerpt' ? ' checked' : ''}><span>발췌형 <small>본문 앞부분과 글쓴이를 담은 카드</small></span></label>
          </div>
          <p class="ogp-head">카드 색</p>
          <div class="ogp-colors">
            <label><input type="color" name="bg" value="${esc(cfg.bg)}"><span>배경</span></label>
            <label><input type="color" name="ink" value="${esc(cfg.ink)}"><span>글자</span></label>
            <div class="ogp-swatch" style="background:${esc(cfg.bg)};color:${esc(cfg.ink)}">가나다 Aa</div>
          </div>
          <p class="hint-line">글쓴이가 공유 창에서 링크마다 바꿀 수 있습니다. 카드 색은 새로 만드는 카드부터 적용됩니다.</p>
          <button class="btn" type="submit">저장</button>
        </form>`;
        const form = box.querySelector('form');
        const sw = box.querySelector('.ogp-swatch');
        form.addEventListener('input', () => { sw.style.background = form.elements.bg.value; sw.style.color = form.elements.ink.value; });
        form.addEventListener('submit', async e => {
          e.preventDefault();
          const b = form.querySelector('[type=submit]');
          b.disabled = true;
          try {
            await api.call('saveCfg', { mode: form.elements.mode.value, bg: form.elements.bg.value, ink: form.elements.ink.value });
            api.toast('공개 링크 미리보기 설정을 저장했습니다.');
          } catch (x) { api.toast(api.errMsg(x)); } finally { b.disabled = false; }
        });
      },
    },
  };
});
