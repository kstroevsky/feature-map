/* Generated from packages/design-preview/src/entry.ts. Do not hand-edit. */
(function() {
	// packages/design-preview/src/binding-resolver.ts
	function canvasDef(data, cid) {
		return data ? data.canvases.find((c) => c.id === cid) : void 0;
	}
	function boardDef(data, cid, file) {
		const c = canvasDef(data, cid);
		return c ? c.boards.find((b) => b.file === file) : void 0;
	}
	function boardRank(data, cid, file) {
		const c = canvasDef(data, cid);
		if (!data || !c) return -1;
		const b = boardDef(data, cid, file);
		return data.canvases.indexOf(c) * 1e3 + (b ? c.boards.indexOf(b) : -1);
	}
	function shortTitle(data, cid, file) {
		const b = boardDef(data, cid, file);
		return b ? b.title : file;
	}
	function countBindings(data, id) {
		return data && data.bindings[id] ? data.bindings[id].length : 0;
	}
	function countSteps(data, id) {
		const b = data && data.bindings[id];
		if (!b) return 0;
		const set = {};
		b.forEach((r) => {
			if (r.step != null) set[r.step] = 1;
		});
		return Object.keys(set).length;
	}
	function variantsOf(data, id) {
		return data && data.variants && data.variants[id] && data.variants[id].variants || [];
	}
	function choiceOf(data, opts, id) {
		if (opts.variantOf) return opts.variantOf(id) || {};
		return data && data.variants && data.variants[id] && data.variants[id].chosen || {};
	}
	function variantState(data, opts, id, name) {
		const c = choiceOf(data, opts, id);
		if (c.chosen === name) return "chosen";
		if ((c.rejected || []).includes(name) || c.chosen && c.chosen !== name) return "rejected";
		return "";
	}
	/** The way of drawing a feature to show first: the chosen one, else the first not rejected. */
	function defaultVariant(data, opts, id) {
		const vs = variantsOf(data, id);
		if (!vs.length) return "";
		const c = choiceOf(data, opts, id);
		if (c.chosen && vs.some((v) => v.name === c.chosen)) return c.chosen;
		return (vs.filter((v) => !(c.rejected || []).includes(v.name))[0] || vs[0]).name;
	}
	function variantTitle(data, id, name) {
		const v = variantsOf(data, id).find((x) => x.name === name);
		return v ? v.title : name;
	}
	/** Records of one way of drawing the feature, plus the elements every way shares. */
	function recsFor(data, id, variant) {
		return (data && data.bindings[id] || []).filter((r) => !variant || !r.variant || r.variant === variant);
	}
	function boardsFor(data, id, variant) {
		const seen = {};
		const out = [];
		recsFor(data, id, variant).forEach((r) => {
			const k = r.canvas + "/" + r.board;
			if (!seen[k]) {
				seen[k] = 1;
				out.push({
					canvas: r.canvas,
					board: r.board
				});
			}
		});
		return out.sort((a, b) => boardRank(data, a.canvas, a.board) - boardRank(data, b.canvas, b.board));
	}
	/** Records grouped into what the rail lists: one item per step on a board, one per unstepped element. */
	function itemsFor(data, id, variant) {
		const recs = recsFor(data, id, variant);
		const groups = {};
		const items = [];
		recs.forEach((r) => {
			if (r.step == null) {
				items.push({
					i: 0,
					step: null,
					canvas: r.canvas,
					board: r.board,
					variant: r.variant || "",
					recs: [r],
					prefix: "",
					label: "",
					note: ""
				});
				return;
			}
			const k = r.step + "|" + r.canvas + "|" + r.board + "|" + (r.variant || "");
			if (!groups[k]) {
				groups[k] = {
					i: 0,
					step: r.step,
					canvas: r.canvas,
					board: r.board,
					variant: r.variant || "",
					recs: [],
					prefix: "",
					label: "",
					note: ""
				};
				items.push(groups[k]);
			}
			groups[k].recs.push(r);
		});
		items.sort((a, b) => {
			const sa = a.step == null ? 1e6 : a.step;
			const sb = b.step == null ? 1e6 : b.step;
			if (sa !== sb) return sa - sb;
			const ra = boardRank(data, a.canvas, a.board);
			const rb = boardRank(data, b.canvas, b.board);
			return ra !== rb ? ra - rb : a.recs[0].order - b.recs[0].order;
		});
		items.forEach((it, i) => {
			it.i = i;
			it.prefix = it.recs[0].prefix || "";
			it.label = it.recs[0].label;
			const noted = it.recs.find((r) => r.note);
			it.note = noted && noted.note ? noted.note : "";
		});
		return items;
	}
	// packages/design-preview/src/dom.ts
	var SVG_NS = "http://www.w3.org/2000/svg";
	function tr(text) {
		const i18n = window.FeatureMapI18n;
		return i18n && typeof i18n.tr === "function" ? i18n.tr(text) : text;
	}
	function slug(name) {
		return String(name).replace(/\s*\([^)]*\)/g, "").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "");
	}
	function h(tag, attrs, kids) {
		const el = document.createElement(tag);
		if (attrs) Object.keys(attrs).forEach((k) => {
			const value = attrs[k];
			if (k === "text") el.textContent = value == null ? "" : String(value);
			else if (k === "class") el.className = value == null ? "" : String(value);
			else if (value != null) el.setAttribute(k, String(value));
		});
		(kids || []).forEach((c) => {
			if (c) el.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
		});
		return el;
	}
	function btn(attrs, kids) {
		return h("button", Object.assign({ type: "button" }, attrs), kids);
	}
	function div(cls, attrs, kids) {
		return h("div", Object.assign({ class: cls }, attrs), kids);
	}
	function svgEl(tag, attrs) {
		const el = document.createElementNS(SVG_NS, tag);
		if (attrs) Object.keys(attrs).forEach((k) => {
			const value = attrs[k];
			if (value != null) el.setAttribute(k, String(value));
		});
		return el;
	}
	function svgIcon(d) {
		const el = svgEl("svg", {
			viewBox: "0 0 24 24",
			class: "fb-icon",
			"aria-hidden": "true"
		});
		el.appendChild(svgEl("path", { d }));
		return el;
	}
	function on(target, type, listener, options) {
		target.addEventListener(type, listener, options);
	}
	function setSize(el, w, hPx) {
		el.style.width = w + "px";
		el.style.height = hPx + "px";
	}
	function sleep(ms) {
		return new Promise((resolve) => {
			setTimeout(resolve, ms);
		});
	}
	function isField(target) {
		if (!target || !(target instanceof Element)) return false;
		return target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.tagName === "SELECT";
	}
	function isReducedMotion() {
		return !!(typeof window !== "undefined" && window.matchMedia && window.matchMedia("(prefers-reduced-motion: reduce)").matches);
	}
	// packages/design-preview/src/chrome.ts
	function trapDialogFocus(root, e) {
		const focusable = Array.from(root.querySelectorAll("button:not([disabled]), a[href], iframe")).filter((x) => x.offsetParent !== null);
		if (!focusable.length) return;
		const first = focusable[0];
		const last = focusable[focusable.length - 1];
		if (e.shiftKey && document.activeElement === first) {
			e.preventDefault();
			last.focus();
		} else if (!e.shiftKey && document.activeElement === last) {
			e.preventDefault();
			first.focus();
		}
	}
	function buildViewerChrome() {
		const leftArrow = "M15 18l-6-6 6-6";
		const rightArrow = "M9 18l6-6-6-6";
		const root = div("fb", {
			role: "dialog",
			"aria-modal": "true",
			"aria-labelledby": "fb-title",
			hidden: ""
		});
		const close = btn({
			class: "fb-close",
			"aria-label": tr("Close design view (Esc)")
		}, [svgIcon(leftArrow)]);
		const eyebrow = div("fb-eyebrow");
		const title = h("h2", {
			id: "fb-title",
			class: "fb-title"
		});
		const meta = div("fb-meta");
		const open = h("a", {
			class: "fb-open",
			target: "_blank",
			rel: "noopener"
		}, [tr("Open canvas in Claude") + " ", h("span", {
			"aria-hidden": "true",
			text: "↗"
		})]);
		const seqPrev = btn({
			class: "fb-btn",
			"aria-label": tr("Previous feature ([)")
		}, [svgIcon(leftArrow)]);
		const seqNext = btn({
			class: "fb-btn",
			"aria-label": tr("Next feature (])")
		}, [svgIcon(rightArrow)]);
		const seqPos = h("span", { class: "fb-seqpos" });
		const seq = div("fb-seqnav", {
			role: "group",
			"aria-label": tr("Features in the list"),
			hidden: ""
		}, [
			seqPrev,
			seqPos,
			seqNext
		]);
		const bar = h("header", { class: "fb-bar" }, [
			close,
			div("fb-head", null, [eyebrow, title]),
			meta,
			open,
			seq
		]);
		const vbar = div("fb-vbar", {
			role: "group",
			"aria-label": tr("Ways this feature is drawn"),
			hidden: ""
		});
		const tabs = div("fb-tabs", {
			role: "tablist",
			"aria-label": tr("Boards")
		});
		const fitEl = div("fb-fit");
		const split = div("fb-split", { hidden: "" });
		const loading = div("fb-loading", { role: "status" });
		const failed = div("fb-failed", { hidden: "" }, [h("strong", { text: tr("This board did not render here.") }), h("span", { text: tr("Its runtime could not start inside this page. The list on the right still shows what is bound; open the canvas in Claude to see it.") })]);
		const stage = div("fb-stage", null, [
			fitEl,
			split,
			loading,
			failed
		]);
		const play = btn({ class: "fb-btn fb-primary" });
		const prev = btn({
			class: "fb-btn",
			"aria-label": tr("Previous step")
		}, [svgIcon(leftArrow)]);
		const next = btn({
			class: "fb-btn",
			"aria-label": tr("Next step")
		}, [svgIcon(rightArrow)]);
		const reset = btn({
			class: "fb-btn fb-ghost",
			text: tr("Reset boards")
		});
		const before = btn({
			class: "fb-btn fb-ghost",
			"aria-pressed": "false",
			hidden: "",
			text: tr("Before the last change")
		});
		const zoomWhole = btn({
			class: "fb-btn",
			"aria-pressed": "false",
			text: tr("Whole boards"),
			title: tr("Zoom both out to the whole board (0)")
		});
		const zoomOut = btn({
			class: "fb-btn",
			"aria-label": tr("Zoom both out (−)"),
			title: tr("Zoom both out (−)"),
			text: "−"
		});
		const zoomIn = btn({
			class: "fb-btn",
			"aria-label": tr("Zoom both in (+)"),
			title: tr("Zoom both in (+)"),
			text: "+"
		});
		const zoomFeat = btn({
			class: "fb-btn",
			"aria-pressed": "true",
			text: tr("Fit the feature"),
			title: tr("Zoom both to the feature (F)")
		});
		const zoom = div("fb-zoom", {
			role: "group",
			"aria-label": tr("Zoom both boards"),
			hidden: ""
		}, [
			zoomWhole,
			zoomOut,
			zoomIn,
			zoomFeat
		]);
		const capMeta = div("fb-capmeta");
		const cap = h("p", {
			class: "fb-cap",
			"aria-live": "polite"
		});
		const player = div("fb-player", null, [div("fb-ctl", null, [
			play,
			prev,
			next,
			reset,
			before,
			zoom
		]), div("fb-capwrap", null, [capMeta, cap])]);
		const list = h("ol", { class: "fb-list" });
		const rail = h("aside", {
			class: "fb-rail",
			"aria-label": tr("Bound elements")
		}, [
			div("fb-eyebrow", { text: tr("Bound elements") }),
			list,
			h("p", {
				class: "fb-how",
				text: tr("Numbered elements form the walkthrough; buttons and links with a number are pressed during playback. Elements marked · are bound without a step. You can also click the board itself. The element names here were written by Claude when binding; the boards are the designers'.")
			})
		]);
		const main = div("fb-main", null, [
			vbar,
			tabs,
			stage,
			player
		]);
		root.appendChild(bar);
		root.appendChild(div("fb-body", null, [main, rail]));
		document.body.appendChild(root);
		return {
			root,
			close,
			eyebrow,
			title,
			meta,
			open,
			seq,
			seqPrev,
			seqNext,
			seqPos,
			vbar,
			tabs,
			fit: fitEl,
			split,
			stage,
			loading,
			failed,
			play,
			prev,
			next,
			reset,
			before,
			zoom,
			zoomWhole,
			zoomOut,
			zoomIn,
			zoomFeat,
			cap,
			capMeta,
			list
		};
	}
	function renderPlayerControls(ctx) {
		const ui = ctx.ui;
		const cur = ctx.cur;
		const hasSteps = cur.steps.some((x) => x.step != null);
		ui.play.textContent = tr(cur.playing ? "Pause" : cur.stepIdx == null ? hasSteps ? "Play walkthrough" : "Tour elements" : cur.stepIdx >= cur.steps.length - 1 ? "Play again" : "Resume");
		ui.play.setAttribute("aria-pressed", String(!!cur.playing));
		ui.prev.disabled = cur.stepIdx == null || cur.stepIdx <= 0;
		ui.next.disabled = cur.stepIdx != null && cur.stepIdx >= cur.steps.length - 1;
	}
	function renderZoomControls(ctx) {
		const ui = ctx.ui;
		const cur = ctx.cur;
		if (!ui || !cur || !cur.cmp) return;
		const t = cur.cmp.t;
		ui.zoomOut.disabled = t <= 0;
		ui.zoomIn.disabled = t >= 1;
		ui.zoomWhole.setAttribute("aria-pressed", String(t <= 0));
		ui.zoomFeat.setAttribute("aria-pressed", String(t >= 1));
	}
	function renderSequenceNav(ctx) {
		const ui = ctx.ui;
		const cur = ctx.cur;
		const seq = ctx.seq;
		if (!ui || !cur) return;
		const i = seq ? seq.indexOf(cur.fid) : -1;
		ui.seq.hidden = !(seq && seq.length > 1 && i >= 0);
		if (ui.seq.hidden || !seq) return;
		ui.seqPos.textContent = i + 1 + " / " + seq.length;
		ui.seqPrev.disabled = i <= 0;
		ui.seqNext.disabled = i >= seq.length - 1;
	}
	/** The ways a feature is drawn, as switches above the boards, and the compare toggle. */
	function renderVariantBar(ctx) {
		const ui = ctx.ui;
		const cur = ctx.cur;
		const fid = cur.fid;
		const sessionToken = cur.token;
		const vs = variantsOf(ctx.data, fid);
		ui.vbar.textContent = "";
		ui.vbar.hidden = vs.length < 2;
		if (vs.length < 2) return;
		ui.vbar.appendChild(h("span", {
			class: "fb-vlab",
			text: tr("Ways drawn")
		}));
		vs.forEach((v) => {
			const stt = variantState(ctx.data, ctx.opts, fid, v.name);
			const active = cur.cmp ? v.name === cur.cmp.a || v.name === cur.cmp.b : v.name === cur.variant;
			const b = btn({
				class: "fb-vchip" + (stt === "rejected" ? " is-rejected" : ""),
				"aria-pressed": String(active)
			}, [v.title, stt ? h("small", { text: tr(stt === "chosen" ? "chosen" : "not chosen") }) : null]);
			on(b, "click", () => {
				const live = ctx.cur;
				if (!live || live.token !== sessionToken) return;
				if (live.cmp) {
					if (v.name !== live.cmp.a) ctx.open(fid, { compare: [live.cmp.a, v.name] });
				} else if (v.name !== live.variant) ctx.open(fid, { variant: v.name });
			});
			ui.vbar.appendChild(b);
		});
		const cmpBtn = btn({
			class: "fb-btn fb-cmp",
			"aria-pressed": String(!!cur.cmp),
			text: tr(cur.cmp ? "Show one" : "Compare side by side")
		});
		on(cmpBtn, "click", () => {
			const live = ctx.cur;
			if (!live || live.token !== sessionToken) return;
			if (live.cmp) ctx.open(fid, { variant: live.cmp.a });
			else ctx.open(fid, { compare: true });
		});
		ui.vbar.appendChild(cmpBtn);
	}
	function renderBoardTabs(ctx, onSelectBoard) {
		const ui = ctx.ui;
		const cur = ctx.cur;
		ui.tabs.textContent = "";
		const bs = cur.cmp ? [] : boardsFor(ctx.data, cur.fid, cur.variant);
		ui.tabs.hidden = bs.length < 2;
		bs.forEach((x) => {
			const n = cur.items.filter((it) => it.canvas === x.canvas && it.board === x.board).length;
			const active = cur.active && cur.active.cid === x.canvas && cur.active.file === x.board;
			const b = btn({
				class: "fb-tab",
				role: "tab",
				"aria-selected": String(!!active)
			}, [shortTitle(ctx.data, x.canvas, x.board), h("span", {
				class: "fb-n",
				text: String(n)
			})]);
			on(b, "click", () => onSelectBoard(x.canvas, x.board));
			ui.tabs.appendChild(b);
		});
	}
	function renderElementRail(ctx, onSelectItem, onHoverItem) {
		const ui = ctx.ui;
		const cur = ctx.cur;
		ui.list.textContent = "";
		cur.items.forEach((it) => {
			const active = !!cur.focus && cur.focus.includes(it.i);
			const b = btn({
				class: "fb-item",
				"data-i": it.i,
				"aria-current": active ? "step" : null
			}, [h("span", {
				class: "fb-step" + (it.step == null ? " is-plain" : ""),
				text: it.step == null ? "·" : String(it.step)
			}), h("span", { class: "fb-lab" }, [h("span", { text: it.label }), h("small", { text: (it.prefix ? it.prefix + " · " : "") + (cur.cmp && it.variant ? variantTitle(ctx.data, cur.fid, it.variant) + " · " : "") + shortTitle(ctx.data, it.canvas, it.board) + (it.recs.length > 1 ? " · " + it.recs.length + " parts" : "") })])]);
			on(b, "click", () => onSelectItem(it));
			on(b, "mouseenter", () => onHoverItem(it.i));
			on(b, "mouseleave", () => onHoverItem(null));
			ui.list.appendChild(h("li", null, [b]));
		});
	}
	/**
	* Mounts compare panes through the React `FeatureMapIslands.mountFeatureComparison` bridge when
	* available, falling back cleanly to the viewer's own DOM chrome if disabled or unavailable.
	*/
	function mountComparePanes(ctx, names) {
		const ui = ctx.ui;
		const cur = ctx.cur;
		const fid = cur.fid;
		const sessionToken = cur.token;
		const islands = window.FeatureMapIslands;
		if (islands && typeof islands.mountFeatureComparison === "function") try {
			const mounted = islands.mountFeatureComparison(ui.split, {
				panes: names.map((name) => ({
					name,
					title: variantTitle(ctx.data, fid, name),
					state: variantState(ctx.data, ctx.opts, fid, name)
				})),
				onPlay: (name) => {
					const live = ctx.cur;
					if (live && live.token === sessionToken && live.cmp) ctx.open(fid, { variant: name });
				},
				t: tr
			});
			if (mounted && Array.isArray(mounted.panes) && mounted.panes.length === 2 && mounted.panes.every((pane) => pane && pane.fitHost && pane.errorHost) && typeof mounted.unmount === "function") {
				cur.compareUnmount = mounted.unmount;
				return mounted.panes;
			}
			if (mounted && typeof mounted.unmount === "function") mounted.unmount();
		} catch (err) {
			console.warn("Could not mount React comparison panes; using the legacy renderer.", err);
		}
		ui.split.textContent = "";
		return names.map((name) => {
			const stt = variantState(ctx.data, ctx.opts, fid, name);
			const playBtn = btn({
				class: "fb-btn fb-ghost",
				text: tr("Play this one")
			});
			on(playBtn, "click", () => {
				const live = ctx.cur;
				if (live && live.token === sessionToken && live.cmp) ctx.open(fid, { variant: name });
			});
			const fitEl = div("fb-fit fb-vp");
			const errorHost = div("fb-pfail-host");
			const pane = h("section", {
				class: "fb-pane",
				"aria-label": variantTitle(ctx.data, fid, name)
			}, [div("fb-phead", null, [
				h("b", { text: variantTitle(ctx.data, fid, name) }),
				stt ? h("span", {
					class: "fb-vst " + stt,
					text: tr(stt === "chosen" ? "chosen" : "not chosen")
				}) : null,
				playBtn
			]), div("fb-pstage", null, [fitEl, errorHost])]);
			ui.split.appendChild(pane);
			return {
				name,
				fitHost: fitEl,
				errorHost
			};
		});
	}
	// packages/design-preview/src/highlight-layer.ts
	/** Slightly above the design's own size: close enough to read with surroundings. */
	var ZOOM_MAX = 1.25;
	var maskSeq = 0;
	function instances(fr, rec) {
		return fr.rects[String(rec.order)] || [];
	}
	function inBoard(fr, q) {
		return q.x + q.w > 0 && q.y + q.h > 0 && q.x < fr.b.w && q.y < fr.b.h;
	}
	function hits(fr, q) {
		const cx = q.x + q.w / 2;
		const cy = q.y + q.h / 2;
		return cx >= 0 && cy >= 0 && cx <= fr.b.w && cy <= fr.b.h && !!q.hit;
	}
	function pickInstance(fr, rec) {
		const list = instances(fr, rec);
		if (list.length < 2) return list[0] || null;
		const visible = list.filter((q) => hits(fr, q));
		if (!visible.length) return list.find((q) => inBoard(fr, q)) || list[0] || null;
		const mid = fr.b.h / 2;
		return visible.sort((a, b) => Math.abs(a.y + a.h / 2 - mid) - Math.abs(b.y + b.h / 2 - mid))[0] || null;
	}
	/** What a step does: "click", "select" or null. data-feature-do overrides the guess. */
	function actionOf(it, fr) {
		if (it.step == null || it.recs.length !== 1) return null;
		const rec = it.recs[0];
		if (!rec || rec.do === "none") return null;
		if (rec.do === "select" || rec.do === "click") return rec.do;
		const q = fr ? pickInstance(fr, rec) : null;
		return q && q.clickable ? "click" : null;
	}
	function padded(fr, q) {
		const pad = 5;
		const x1 = Math.max(0, q.x - pad);
		const y1 = Math.max(0, q.y - pad);
		const x2 = Math.min(fr.b.w, q.x + q.w + pad);
		const y2 = Math.min(fr.b.h, q.y + q.h + pad);
		return x2 > x1 && y2 > y1 ? {
			x: x1,
			y: y1,
			w: x2 - x1,
			h: y2 - y1
		} : null;
	}
	/** Boxes for an item: a group of elements is one box; one repeated element is a box per visible instance. */
	function boxesFor(fr, it, acting) {
		if (it.recs.length > 1) {
			let x1 = 1e400;
			let y1 = 1e400;
			let x2 = -1e400;
			let y2 = -1e400;
			let count = 0;
			it.recs.forEach((rec) => {
				const q = pickInstance(fr, rec);
				if (!q || !inBoard(fr, q)) return;
				count++;
				x1 = Math.min(x1, q.x);
				y1 = Math.min(y1, q.y);
				x2 = Math.max(x2, q.x + q.w);
				y2 = Math.max(y2, q.y + q.h);
			});
			const union = count ? padded(fr, {
				x: x1,
				y: y1,
				w: x2 - x1,
				h: y2 - y1
			}) : null;
			return union ? [union] : [];
		}
		const rec = it.recs[0];
		if (!rec) return [];
		const list = instances(fr, rec);
		if (list.length <= 1 || acting) {
			const one = pickInstance(fr, rec);
			const box = one && inBoard(fr, one) ? padded(fr, one) : null;
			return box ? [box] : [];
		}
		return list.filter((x) => hits(fr, x)).slice(0, 12).map((q) => padded(fr, q)).filter((b) => !!b);
	}
	/** The area a compare pane zooms to: this way's own bound elements on the board (else shared ones), with room around them. */
	function focusBox(session, fr) {
		const mine = (shared) => session.items.filter((it) => it.canvas === fr.cid && it.board === fr.file && (shared ? !it.variant : it.variant === fr.variant));
		let items = mine(false);
		if (!items.length) items = mine(true);
		let x1 = 1e400;
		let y1 = 1e400;
		let x2 = -1e400;
		let y2 = -1e400;
		items.forEach((it) => {
			it.recs.forEach((rec) => {
				const q = pickInstance(fr, rec);
				if (!q || !inBoard(fr, q)) return;
				x1 = Math.min(x1, q.x);
				y1 = Math.min(y1, q.y);
				x2 = Math.max(x2, q.x + q.w);
				y2 = Math.max(y2, q.y + q.h);
			});
		});
		if (!isFinite(x1)) return null;
		const margin = Math.max(140, Math.max(x2 - x1, y2 - y1) * .6);
		x1 = Math.max(0, x1 - margin);
		y1 = Math.max(0, y1 - margin);
		x2 = Math.min(fr.b.w, x2 + margin);
		y2 = Math.min(fr.b.h, y2 + margin);
		return {
			x: x1,
			y: y1,
			w: x2 - x1,
			h: y2 - y1
		};
	}
	/** The step's element with room around it, in board pixels; null when it is not on the board. */
	function stepBox(fr, it) {
		const rec = it && it.recs[0];
		const q = rec ? pickInstance(fr, rec) : null;
		if (!q || !inBoard(fr, q)) return null;
		const margin = Math.max(120, Math.max(q.w, q.h) * .8);
		const x1 = Math.max(0, q.x - margin);
		const y1 = Math.max(0, q.y - margin);
		const x2 = Math.min(fr.b.w, q.x + q.w + margin);
		const y2 = Math.min(fr.b.h, q.y + q.h + margin);
		return {
			x: x1,
			y: y1,
			w: x2 - x1,
			h: y2 - y1
		};
	}
	function clampOffset(value, size, viewport) {
		return size <= viewport ? (viewport - size) / 2 : Math.min(0, Math.max(viewport - size, value));
	}
	function computePanePlacement(W, H, bw, bh, box, t, pan) {
		const whole = Math.min(1, W / bw, H / bh);
		const feat = box ? Math.max(whole, Math.min(ZOOM_MAX, W / box.w, H / box.h)) : whole;
		const k = whole * Math.pow(feat / whole, t);
		const cx = bw / 2 + ((box ? box.x + box.w / 2 : bw / 2) - bw / 2) * Math.min(1, t * 1.5);
		const cy = bh / 2 + ((box ? box.y + box.h / 2 : bh / 2) - bh / 2) * Math.min(1, t * 1.5);
		const baseX = W / 2 - cx * k;
		const baseY = H / 2 - cy * k;
		const p = pan || {
			x: 0,
			y: 0
		};
		const tx = clampOffset(baseX + p.x, bw * k, W);
		const ty = clampOffset(baseY + p.y, bh * k, H);
		return {
			tx,
			ty,
			scale: k,
			pan: {
				x: tx - baseX,
				y: ty - baseY
			}
		};
	}
	function drawFrameOverlay(cur, fr) {
		const svg = fr.svg;
		const sc = fr.scale || (cur ? cur.scale || 1 : 1);
		while (svg.firstChild) svg.removeChild(svg.firstChild);
		if (!cur || fr.failed) return;
		const mine = cur.items.filter((it) => it.canvas === fr.cid && it.board === fr.file && (!fr.variant || !it.variant || it.variant === fr.variant));
		const focus = cur.focus;
		const shown = [];
		mine.forEach((it) => {
			const focused = !!focus && focus.includes(it.i);
			boxesFor(fr, it, focused && !!actionOf(it, fr) || !!focus && !focused && cur.hover !== it.i).forEach((box, k) => {
				shown.push({
					it,
					box,
					first: k === 0
				});
			});
		});
		const holes = shown.filter((x) => !focus || focus.includes(x.it.i) || cur.hover === x.it.i);
		const id = "fbm" + ++maskSeq;
		const defs = svgEl("defs");
		const mask = svgEl("mask", {
			id,
			maskUnits: "userSpaceOnUse",
			x: 0,
			y: 0,
			width: fr.b.w,
			height: fr.b.h
		});
		mask.appendChild(svgEl("rect", {
			x: 0,
			y: 0,
			width: fr.b.w,
			height: fr.b.h,
			fill: "#fff"
		}));
		holes.forEach((x) => {
			mask.appendChild(svgEl("rect", {
				x: x.box.x,
				y: x.box.y,
				width: x.box.w,
				height: x.box.h,
				rx: 6,
				fill: "#000"
			}));
		});
		defs.appendChild(mask);
		svg.appendChild(defs);
		svg.appendChild(svgEl("rect", {
			class: "fb-dim" + (focus ? " is-focus" : ""),
			x: 0,
			y: 0,
			width: fr.b.w,
			height: fr.b.h,
			mask: "url(#" + id + ")"
		}));
		const sw = Math.max(1.5, 2 / sc);
		shown.forEach((x) => {
			const on = focus ? focus.includes(x.it.i) : true;
			const hov = cur.hover === x.it.i;
			svg.appendChild(svgEl("rect", {
				class: "fb-box" + (on ? " is-on" : "") + (hov ? " is-hover" : "") + (focus && on ? " is-focus" : ""),
				x: x.box.x,
				y: x.box.y,
				width: x.box.w,
				height: x.box.h,
				rx: 6,
				"stroke-width": sw
			}));
		});
		const r = Math.max(9, 11 / sc);
		const fs = Math.max(10, 12 / sc);
		shown.forEach((x) => {
			if (x.it.step == null || !x.first) return;
			const g = svgEl("g", { class: "fb-badge" + ((focus ? focus.includes(x.it.i) : true) ? " is-on" : "") });
			const cx = Math.max(r, x.box.x);
			const cy = Math.max(r, x.box.y);
			g.appendChild(svgEl("circle", {
				cx,
				cy,
				r
			}));
			const t = svgEl("text", {
				x: cx,
				y: cy,
				"font-size": fs,
				"text-anchor": "middle",
				"dominant-baseline": "central"
			});
			t.textContent = String(x.it.step);
			g.appendChild(t);
			svg.appendChild(g);
		});
		if (cur.press && cur.press.fr === fr) {
			const p = cur.press;
			svg.appendChild(svgEl("circle", {
				class: "fb-press",
				cx: p.x,
				cy: p.y,
				r: Math.max(14, 22 / sc)
			}));
		}
	}
	function placeComparePane(cur, fr) {
		const vp = fr.fitEl;
		if (!cur.cmp || !vp) return;
		const W = vp.clientWidth;
		const H = vp.clientHeight;
		if (!W || !H) return;
		const placed = computePanePlacement(W, H, fr.b.w, fr.b.h, focusBox(cur, fr), cur.cmp.t, fr.pan || null);
		fr.pan = placed.pan;
		fr.scale = placed.scale;
		fr.wrap.style.transform = "translate(" + placed.tx + "px, " + placed.ty + "px) scale(" + placed.scale + ")";
		drawFrameOverlay(cur, fr);
	}
	function measureFrame(cur, fr) {
		if (cur && cur.cmp && fr.fitEl && !fr.userPanned) {
			placeComparePane(cur, fr);
			return;
		}
		drawFrameOverlay(cur, fr);
	}
	function redrawSession(cur) {
		if (!cur) return;
		if (cur.cmp) cur.cmp.frames.forEach((fr) => drawFrameOverlay(cur, fr));
		else if (cur.active) drawFrameOverlay(cur, cur.active);
	}
	function fitSession(ctx) {
		const cur = ctx.cur;
		const ui = ctx.ui;
		if (!cur || !ui) return;
		if (cur.cmp) {
			cur.cmp.frames.forEach((fr) => placeComparePane(cur, fr));
			ctx.renderZoom();
			return;
		}
		if (!cur.active) return;
		const fr = cur.active;
		const b = fr.b;
		const W = ui.stage.clientWidth - 24;
		const H = ui.stage.clientHeight - 24;
		let sc = Math.min(1, W / b.w, H > 160 ? H / b.h : 1e400);
		if (!isFinite(sc) || sc <= 0) sc = Math.min(1, W / b.w);
		const z = cur.zoomTo && cur.zoomTo.fr === fr ? stepBox(fr, cur.zoomTo.it) : null;
		const k = z && sc < .6 ? Math.max(sc, Math.min(ZOOM_MAX, W / z.w, H / z.h)) : sc;
		if (z && k > sc * 1.15) {
			const vw = Math.min(W, b.w * k);
			const vh = Math.min(H, b.h * k);
			const tx = clampOffset(vw / 2 - (z.x + z.w / 2) * k, b.w * k, vw);
			const ty = clampOffset(vh / 2 - (z.y + z.h / 2) * k, b.h * k, vh);
			cur.scale = k;
			fr.scale = k;
			cur.zoomed = true;
			fr.wrap.style.transform = "translate(" + tx + "px, " + ty + "px) scale(" + k + ")";
			if (fr.prevWrap) fr.prevWrap.style.transform = fr.wrap.style.transform;
			setSize(ui.fit, Math.round(vw), Math.round(vh));
			drawFrameOverlay(cur, fr);
			return;
		}
		cur.zoomed = false;
		cur.scale = sc;
		fr.scale = sc;
		fr.wrap.style.transform = "scale(" + sc + ")";
		if (fr.prevWrap) fr.prevWrap.style.transform = fr.wrap.style.transform;
		setSize(ui.fit, Math.round(b.w * sc), Math.round(b.h * sc));
		drawFrameOverlay(cur, fr);
	}
	/** Drag to move a pane's board; scroll moves it too; pinch or Ctrl/⌘ + scroll zooms both panes. */
	function createPanLayer(ctx, fr) {
		const layer = div("fb-panlayer", { "aria-hidden": "true" });
		let drag = null;
		on(layer, "pointerdown", ((e) => {
			drag = {
				x: e.clientX,
				y: e.clientY
			};
			layer.setPointerCapture(e.pointerId);
			layer.classList.add("is-dragging");
		}));
		on(layer, "pointermove", ((e) => {
			if (!drag || !ctx.cur) return;
			const p = fr.pan || {
				x: 0,
				y: 0
			};
			fr.pan = {
				x: p.x + e.clientX - drag.x,
				y: p.y + e.clientY - drag.y
			};
			fr.userPanned = true;
			drag = {
				x: e.clientX,
				y: e.clientY
			};
			placeComparePane(ctx.cur, fr);
		}));
		const end = () => {
			drag = null;
			layer.classList.remove("is-dragging");
		};
		on(layer, "pointerup", end);
		on(layer, "pointercancel", end);
		on(layer, "wheel", ((e) => {
			e.preventDefault();
			if (!ctx.cur || !ctx.cur.cmp) return;
			if (e.ctrlKey || e.metaKey) {
				ctx.setZoom(ctx.cur.cmp.t - e.deltaY / 400);
				return;
			}
			const p = fr.pan || {
				x: 0,
				y: 0
			};
			fr.pan = {
				x: p.x - e.deltaX,
				y: p.y - e.deltaY
			};
			fr.userPanned = true;
			placeComparePane(ctx.cur, fr);
		}), { passive: false });
		return layer;
	}
	var BOARD_CSP_META = `<meta http-equiv="Content-Security-Policy" content="object-src 'none'; base-uri 'none'; form-action 'none';">`;
	var WS_RE = /[ \t\n\f\r]/;
	var TRIVIA_RE = /(?:[ \t\n\f\r]|<!-{2}(?:>|->|[\s\S]*?--!?>))*/y;
	var DOCTYPE_RE = /<!doctype[^>]*>/iy;
	function skipTrivia(html, pos) {
		TRIVIA_RE.lastIndex = pos;
		TRIVIA_RE.exec(html);
		return TRIVIA_RE.lastIndex;
	}
	/**
	* Linear-time WHATWG HTML5 §13.2.5.32–40 start-tag scanner for `<name ...>` at `start`.
	* Handles quoted values strictly after `=`, literal quotes in names/unquoted values,
	* ASCII whitespace boundaries, and self-closing slashes without regex backtracking.
	*/
	function scanStartTag(html, start, name) {
		const end = start + 1 + name.length;
		if (html[start] !== "<" || end >= html.length || html.slice(start + 1, end).toLowerCase() !== name) return -1;
		const sep = html[end];
		if (sep !== ">" && sep !== "/" && !WS_RE.test(sep)) return -1;
		for (let i = end, s = 0; i < html.length; i++) {
			const ch = html[i];
			if (ch === ">") return i + 1;
			if (s === 3) {
				if (ch === "\"" || ch === "'") {
					i = html.indexOf(ch, i + 1);
					if (i < 0) return -1;
					s = 0;
				} else if (!WS_RE.test(ch)) s = 4;
			} else if (s === 4) {
				if (WS_RE.test(ch)) s = 0;
			} else if (ch === "/") s = 0;
			else if (ch === "=" && s > 0) s = 3;
			else if (WS_RE.test(ch)) {
				if (s === 1) s = 2;
			} else s = 1;
		}
		return -1;
	}
	/**
	* Prologue-anchored insertion following HTML5's initial / before-html / before-head
	* states so body markup, quoted attributes, and inert containers can never hijack
	* `<head>` placement.
	*/
	function findHeadInsertPos(html) {
		let pos = skipTrivia(html, html[0] === "﻿" ? 1 : 0);
		DOCTYPE_RE.lastIndex = pos;
		if (DOCTYPE_RE.exec(html)) pos = skipTrivia(html, DOCTYPE_RE.lastIndex);
		const htmlEnd = scanStartTag(html, pos, "html");
		if (htmlEnd >= 0) pos = skipTrivia(html, htmlEnd);
		const headEnd = scanStartTag(html, pos, "head");
		if (headEnd >= 0) pos = headEnd;
		return {
			pos,
			wrapInHead: htmlEnd >= 0 && headEnd < 0
		};
	}
	function insertInHead(html, insertion, skipIfPresent = false) {
		const { pos, wrapInHead } = findHeadInsertPos(html);
		if (skipIfPresent && html.startsWith(insertion, pos)) return html;
		const wrapped = wrapInHead ? `<head>${insertion}</head>` : insertion;
		return html.slice(0, pos) + wrapped + html.slice(pos);
	}
	/**
	* Ensures the preview CSP `<meta>` is first inside `<head>`, then inserts `insertion`
	* immediately after it (ahead of all board scripts) using the same prologue scanner.
	*/
	function insertAfterCsp(html, insertion) {
		if (!html) return html;
		const hardened = hardenBoardHtml(html);
		const { pos } = findHeadInsertPos(hardened);
		const after = hardened.startsWith("<meta http-equiv=\"Content-Security-Policy\" content=\"object-src 'none'; base-uri 'none'; form-action 'none';\">", pos) ? pos + BOARD_CSP_META.length : pos;
		return hardened.slice(0, after) + insertion + hardened.slice(after);
	}
	/**
	* Inject the preview CSP `<meta>` at the start of `<head>` ahead of all board scripts.
	* Stacks alongside any board-authored CSP (CSP3 intersection) and stays idempotent
	* while preserving `<!DOCTYPE>` and quoted attributes.
	*/
	function hardenBoardHtml(html) {
		return html ? insertInHead(html, BOARD_CSP_META, true) : html;
	}
	/**
	* A board's HTML with the design runtime inlined and preview CSP hardening applied,
	* as the viewer renders it (used by `bind.mjs render-check` as well as iframe srcdoc playback).
	*/
	function withRuntime(html, rt, ref) {
		if (!html) return html;
		let result = html;
		if (rt) {
			const s = rt ? "script" : "";
			const tag = `<${s}>${rt.replace(/<\/script/gi, "<\\/script")}</${s}>`;
			const name = String(ref || "support.js").replace(/^\.?\//, "").replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
			const re = new RegExp(`[<]${s}\\s+src=["']\\.?/?${name}["']\\s*>\\s*[<]/${s}>`, "i");
			result = re.test(result) ? result.replace(re, () => tag) : insertInHead(result, tag);
		}
		return hardenBoardHtml(result);
	}
	function createRuntimeLoader(getData, fetchFn = (...args) => fetch(...args)) {
		let runtimeText = null;
		const canvasCache = /* @__PURE__ */ new Map();
		function getCanvas(cid) {
			let pending = canvasCache.get(cid);
			if (!pending) {
				const def = canvasDef(getData(), cid);
				if (!def) return Promise.reject(/* @__PURE__ */ new Error("canvas missing: " + cid));
				const req = fetchFn(def.src).then((response) => {
					if (!response.ok) throw new Error("boards file " + response.status);
					return response.json();
				});
				req.catch(() => {
					if (canvasCache.get(cid) === req) canvasCache.delete(cid);
				});
				canvasCache.set(cid, req);
				pending = req;
			}
			return pending;
		}
		function getRuntime() {
			const data = getData();
			const runtimeUrl = data && data.runtime;
			if (!runtimeUrl) return Promise.resolve("");
			if (!runtimeText) {
				const req = fetchFn(runtimeUrl).then((response) => {
					if (!response.ok) throw new Error("runtime " + response.status);
					return response.text();
				});
				req.catch(() => {
					if (runtimeText === req) runtimeText = null;
				});
				runtimeText = req;
			}
			return runtimeText;
		}
		function loadBoardHtml(canvas, file) {
			return Promise.all([getCanvas(canvas.id), canvas.kind === "html" ? Promise.resolve("") : getRuntime()]).then(([payload, runtime]) => {
				const entry = payload.boards.find((x) => x.file === file);
				if (!entry) throw new Error("board missing");
				return withRuntime(entry.html, runtime, canvas.runtimeRef);
			});
		}
		function prevOf(cid, file) {
			return getCanvas(cid).then((payload) => {
				const entry = payload.boards.find((x) => x.file === file);
				return entry && entry.prev ? {
					html: entry.prev,
					at: entry.prevAt || ""
				} : null;
			}).catch(() => null);
		}
		function reset() {
			runtimeText = null;
			canvasCache.clear();
		}
		return {
			getCanvas,
			getRuntime,
			loadBoardHtml,
			prevOf,
			reset
		};
	}
	// packages/design-preview/src/preview-bridge.ts
	var PREVIEW_BRIDGE_CHANNEL = "fb-preview";
	var PREVIEW_SANDBOX = "allow-scripts";
	var MAX_BRIDGE_KEYS = 2e3;
	var MAX_BRIDGE_INSTANCES = 200;
	var MAX_HREF_LENGTH = 512;
	var fallbackNonceSeq = 0;
	/**
	* Generates a per-frame 128-bit nonce used alongside `event.source` and opaque
	* `"null"` origin checks to bind bridge messages to one preview frame instance.
	*/
	function createPreviewNonce() {
		const cryptoObj = typeof globalThis !== "undefined" ? globalThis.crypto : void 0;
		if (cryptoObj && typeof cryptoObj.getRandomValues === "function") {
			const bytes = /* @__PURE__ */ new Uint8Array(16);
			cryptoObj.getRandomValues(bytes);
			let out = "";
			for (let i = 0; i < bytes.length; i++) out += bytes[i].toString(16).padStart(2, "0");
			return out;
		}
		fallbackNonceSeq += 1;
		return Date.now().toString(16) + "-" + fallbackNonceSeq.toString(16) + "-" + Math.random().toString(16).slice(2, 14) + Math.random().toString(16).slice(2, 14);
	}
	function isPlainRecord(value) {
		return !!value && typeof value === "object" && !Array.isArray(value);
	}
	function isOpaqueOrigin(origin) {
		return typeof origin !== "string" || origin === "" || origin === "null";
	}
	function isBootedMessage(event, expectedSource) {
		return !!expectedSource && event.source === expectedSource && isOpaqueOrigin(event.origin) && isPlainRecord(event.data) && event.data.type === "__dc_booted";
	}
	function sanitizeRectInstance(raw) {
		if (!isPlainRecord(raw)) return null;
		const { x, y, w, h, inst, hit, clickable, isLink } = raw;
		if (typeof x !== "number" || typeof y !== "number" || typeof w !== "number" || typeof h !== "number" || !Number.isFinite(x) || !Number.isFinite(y) || !Number.isFinite(w) || !Number.isFinite(h) || w < 1 || h < 1 || typeof inst !== "number" || !Number.isInteger(inst) || inst < 0 || typeof hit !== "boolean" || typeof clickable !== "boolean" || typeof isLink !== "boolean") return null;
		return {
			x,
			y,
			w,
			h,
			inst,
			hit,
			clickable,
			isLink
		};
	}
	/**
	* Strictly validates an incoming `MessageEvent` from a sandboxed preview frame.
	* Enforces exact `source`, opaque origin (`"null"`), channel, per-frame nonce,
	* discriminated schema, finite coordinates, and bounded collection sizes.
	*/
	function parseBridgeMessage(event, expectedSource, expectedNonce) {
		if (!expectedSource || !expectedNonce || event.source !== expectedSource || !isOpaqueOrigin(event.origin) || !isPlainRecord(event.data) || event.data.channel !== "fb-preview" || event.data.nonce !== expectedNonce) return null;
		const type = event.data.type;
		if (type === "navigate") {
			const href = event.data.href;
			if (typeof href !== "string" || href.length === 0 || href.length > MAX_HREF_LENGTH) return null;
			return {
				type: "navigate",
				href
			};
		}
		if (type === "measure") {
			const ready = event.data.ready;
			const rawRects = event.data.rects;
			if (typeof ready !== "boolean" || !isPlainRecord(rawRects)) return null;
			const rawSeq = event.data.seq;
			let seq;
			if (rawSeq !== void 0) {
				if (typeof rawSeq !== "number" || !Number.isInteger(rawSeq) || rawSeq < 0) return null;
				seq = rawSeq;
			}
			const rawClicked = event.data.clicked;
			let clicked;
			if (rawClicked !== void 0) {
				if (typeof rawClicked !== "boolean") return null;
				clicked = rawClicked;
			}
			const rects = Object.create(null);
			const keys = Object.keys(rawRects);
			if (keys.length > MAX_BRIDGE_KEYS) return null;
			for (let i = 0; i < keys.length; i++) {
				const k = keys[i];
				if (k === "__proto__" || k === "constructor" || k === "prototype") return null;
				const list = rawRects[k];
				if (!Array.isArray(list) || list.length > MAX_BRIDGE_INSTANCES) return null;
				const clean = [];
				for (let j = 0; j < list.length; j++) {
					const item = sanitizeRectInstance(list[j]);
					if (!item) return null;
					clean.push(item);
				}
				rects[k] = clean;
			}
			const out = {
				type: "measure",
				ready,
				rects
			};
			if (seq !== void 0) out.seq = seq;
			if (clicked !== void 0) out.clicked = clicked;
			return out;
		}
		return null;
	}
	function postBridgeCommand(target, nonce, command) {
		if (!target || typeof target.postMessage !== "function" || !nonce) return false;
		try {
			target.postMessage(Object.assign({
				channel: PREVIEW_BRIDGE_CHANNEL,
				nonce
			}, command), "*");
			return true;
		} catch {
			return false;
		}
	}
	function escapeInlineJson(value) {
		return JSON.stringify(value).replace(/</g, "\\u003c").replace(/>/g, "\\u003e").replace(/\u2028/g, "\\u2028").replace(/\u2029/g, "\\u2029");
	}
	function wrapScriptTag(body, dynamicNonEmpty) {
		const tagName = dynamicNonEmpty ? "script" : "";
		return `<${tagName}>${body.replace(/<\/script/gi, "<\\/script")}</${tagName}>`;
	}
	/**
	* Self-contained iframe runtime serialized with `Function.prototype.toString()`
	* so Vite/Oxc minifies it cleanly in `fm-viewer.js` while keeping it readable in
	* `tool/viewer.js`. Must reference ONLY `C` and standard iframe globals.
	*/
	function previewBridgeRuntime(C) {
		"use strict";
		const W = window;
		const D = document;
		const P = W.parent;
		const O = Object;
		const K = O.keys;
		const cr = O.create;
		const cs = D.currentScript;
		if (cs && cs.parentNode) try {
			cs.parentNode.removeChild(cs);
		} catch {}
		["localStorage", "sessionStorage"].forEach((name) => {
			try {
				W[name];
			} catch {
				let map = cr(null);
				const shim = {
					get length() {
						return K(map).length;
					},
					key(index) {
						const keys = K(map);
						return index >= 0 && index < keys.length ? keys[index] : null;
					},
					getItem(key) {
						const k = String(key);
						return k in map ? map[k] : null;
					},
					setItem(key, value) {
						map[String(key)] = String(value);
					},
					removeItem(key) {
						delete map[String(key)];
					},
					clear() {
						map = cr(null);
					}
				};
				try {
					O.defineProperty(W, name, {
						configurable: true,
						enumerable: true,
						get: () => shim
					});
				} catch {}
			}
		});
		if (!C) return;
		const post = P && P !== W && typeof P.postMessage === "function" ? P.postMessage.bind(P) : null;
		const qsa = D.querySelectorAll.bind(D);
		const qs = D.querySelector.bind(D);
		const efp = typeof D.elementFromPoint === "function" ? D.elementFromPoint.bind(D) : null;
		const raf = typeof W.requestAnimationFrame === "function" ? W.requestAnimationFrame.bind(W) : (fn) => W.setTimeout(fn, 16);
		const st = W.setTimeout.bind(W);
		const ct = W.clearTimeout.bind(W);
		const MO = W.MutationObserver;
		const ME = W.MouseEvent;
		const CLICK = "button,a[href],[role=button],input[type=checkbox],input[type=radio],summary";
		let last = cr(null);
		let hooked = false;
		let pending = false;
		let viewed = false;
		let pollT = null;
		let polling = false;
		const emit = (msg) => {
			if (!post) return;
			try {
				const out = O.assign(cr(null), msg);
				out.channel = C.c;
				out.nonce = C.n;
				post(out, "*");
			} catch {}
		};
		const mouse = (el, type, x, y) => {
			if (!ME) return;
			el.dispatchEvent(new ME(type, x != null && y != null ? {
				bubbles: true,
				cancelable: true,
				view: W,
				clientX: x,
				clientY: y,
				button: 0
			} : {
				bubbles: true,
				cancelable: true,
				view: W
			}));
		};
		const clickSel = (sel) => {
			let el = null;
			if (sel) try {
				el = qs(sel);
			} catch {
				el = null;
			}
			if (!el) return false;
			mouse(el, "click");
			return true;
		};
		const soon = () => {
			if (pending) return;
			pending = true;
			raf(() => {
				pending = false;
				measure();
			});
		};
		const installHooks = () => {
			if (hooked) return;
			hooked = true;
			if (pollT) {
				ct(pollT);
				pollT = null;
			}
			try {
				if (MO) new MO(soon).observe(D.body || D.documentElement, {
					subtree: true,
					childList: true,
					attributes: true,
					characterData: true
				});
			} catch {}
			D.addEventListener("scroll", soon, true);
			if (D.fonts && D.fonts.ready) D.fonts.ready.then(soon);
			[
				250,
				900,
				2200
			].forEach((ms) => {
				st(soon, ms);
			});
		};
		const measure = (seq, clicked) => {
			const els = qsa("[data-fb-key]");
			let anyVis = false;
			const rects = cr(null);
			const nodes = cr(null);
			for (let i = 0; i < els.length; i++) {
				const el = els[i];
				const r = el.getBoundingClientRect();
				if (r.width > 0 && r.height > 0) anyVis = true;
				if (r.width < 1 || r.height < 1) continue;
				const k = el.getAttribute("data-fb-key") || "";
				const rl = rects[k] || (rects[k] = []);
				const nl = nodes[k] || (nodes[k] = []);
				const inst = rl.length;
				const cx = r.left + r.width / 2;
				const cy = r.top + r.height / 2;
				let hit = false;
				if (efp && cx >= 0 && cy >= 0 && cx <= C.w && cy <= C.h) try {
					const t = efp(cx, cy);
					hit = !!t && (t === el || el.contains(t) || t.contains(el));
				} catch {
					hit = false;
				}
				let clk = false;
				let lnk = false;
				try {
					clk = el.matches(CLICK) || typeof el.onclick === "function";
					lnk = el.matches("a[href]");
				} catch {}
				nl.push(el);
				rl.push({
					x: r.left,
					y: r.top,
					w: r.width,
					h: r.height,
					inst,
					hit,
					clickable: clk,
					isLink: lnk
				});
			}
			last = nodes;
			const ready = anyVis || C.v && els.length > 0;
			const msg = cr(null);
			msg.type = "measure";
			msg.ready = ready;
			msg.rects = rects;
			if (typeof seq === "number") msg.seq = seq;
			if (typeof clicked === "boolean") msg.clicked = clicked;
			emit(msg);
			if (ready) installHooks();
			return ready;
		};
		const findNode = (k, inst) => {
			const nl = last[k];
			if (nl && nl[inst] && nl[inst].isConnected) return nl[inst];
			const els = qsa("[data-fb-key]");
			let n = 0;
			for (let i = 0; i < els.length; i++) {
				const el = els[i];
				if ((el.getAttribute("data-fb-key") || "") !== k) continue;
				const r = el.getBoundingClientRect();
				if (r.width < 1 || r.height < 1) continue;
				if (n === inst) return el;
				n++;
			}
			return null;
		};
		const act = (k, inst, kind) => {
			const el = findNode(k, inst);
			if (!el) return;
			if (kind === "click") {
				const r = el.getBoundingClientRect();
				mouse(el, "click", r.left + r.width / 2, r.top + r.height / 2);
				return;
			}
			if (kind === "select") {
				const tw = D.createTreeWalker(el, 4);
				let nd;
				let found = null;
				while (nd = tw.nextNode()) if (nd.nodeValue && /\S{2,}\s+\S{2,}/.test(nd.nodeValue)) {
					found = nd;
					break;
				}
				if (!found || !found.nodeValue) return;
				const tx = found.nodeValue;
				const s0 = tx.search(/\S/);
				const m = /^(?:\S+\s+){0,4}\S+/.exec(tx.slice(s0));
				const rg = D.createRange();
				rg.setStart(found, s0);
				rg.setEnd(found, s0 + (m ? m[0].length : Math.min(30, tx.length - s0)));
				const sl = W.getSelection();
				if (sl) {
					sl.removeAllRanges();
					sl.addRange(rg);
				}
				const rr = rg.getBoundingClientRect();
				mouse(el, "mouseup", rr.right, rr.bottom);
			}
		};
		D.addEventListener("click", (e) => {
			const t = e.target;
			const a = t && t.closest ? t.closest("a[href]") : null;
			if (!a) return;
			e.preventDefault();
			if (!C.g) return;
			const href = (a.getAttribute("href") || "").split("#")[0].replace(/^\.\//, "");
			if (href) {
				const nm = cr(null);
				nm.type = "navigate";
				nm.href = href;
				emit(nm);
			}
		}, true);
		W.addEventListener("message", (e) => {
			if (e.source !== P) return;
			const d = e.data;
			if (!d || typeof d !== "object" || d.channel !== C.c || d.nonce !== C.n) return;
			const seq = typeof d.seq === "number" ? d.seq : void 0;
			if (d.type === "measure") {
				measure(seq);
				return;
			}
			if (d.type === "clickView") {
				const ok = typeof d.selector === "string" && clickSel(d.selector);
				measure(seq, ok);
				if (ok) soon();
				return;
			}
			if (d.type === "reveal") {
				const el = typeof d.key === "string" && typeof d.inst === "number" ? findNode(d.key, d.inst) : null;
				if (el) try {
					el.scrollIntoView({
						block: "center",
						inline: "nearest",
						behavior: d.smooth ? "smooth" : "auto"
					});
				} catch {}
				measure(seq);
				return;
			}
			if (d.type === "action") {
				if (typeof d.key === "string" && typeof d.inst === "number" && (d.action === "click" || d.action === "select")) act(d.key, d.inst, d.action);
				measure(seq);
				soon();
			}
		});
		const startPoll = () => {
			if (polling || hooked) return;
			polling = true;
			const t0 = Date.now();
			const tick = () => {
				if (hooked) return;
				if (C.s && !viewed && clickSel(C.s)) viewed = true;
				if (measure()) return;
				if (Date.now() - t0 > 9e3) return;
				pollT = st(tick, 120);
			};
			tick();
		};
		if (D.readyState === "loading") D.addEventListener("DOMContentLoaded", startPoll, { once: true });
		else startPoll();
		W.addEventListener("load", startPoll, { once: true });
	}
	function serializeBridge(argExpr) {
		return `(${previewBridgeRuntime.toString()})(${argExpr});`;
	}
	/**
	* Injects only the ephemeral in-memory storage shim right after CSP in `<head>`
	* for static sandboxed preview frames (such as `showBefore`) that do not use the
	* interactive measurement bridge.
	*/
	function injectStorageShim(html) {
		if (!html) return html;
		return insertAfterCsp(html, wrapScriptTag(serializeBridge("0"), html));
	}
	/**
	* Self-contained bridge script injected at `<head>` start (right after CSP) inside
	* every interactive sandboxed preview iframe. Installs the ephemeral in-memory
	* storage shim, captures DOM/messaging references before board scripts run, and
	* validates incoming parent commands against `window.parent` and the frame nonce.
	*/
	function buildBridgeScript(config) {
		return serializeBridge(escapeInlineJson({
			c: PREVIEW_BRIDGE_CHANNEL,
			n: config.nonce,
			w: config.bw,
			h: config.bh,
			v: !!config.hasViews,
			g: !!config.canNavigate,
			s: config.viewSelector || ""
		}));
	}
	/**
	* Injects the sandboxed preview bridge script immediately after the preview CSP
	* `<meta>` inside `<head>`, avoiding literal script-open tokens in compiled classic bundles.
	*/
	function injectPreviewBridge(html, config) {
		if (!html) return html;
		return insertAfterCsp(html, wrapScriptTag(buildBridgeScript(config), config.nonce));
	}
	// packages/design-preview/src/frame-manager.ts
	var READY_TIMEOUT_MS$1 = 9e3;
	var MEASURE_WAIT_MS = 150;
	var CLICK_VIEW_WAIT_MS = 1e3;
	function isFrameShown(cur, fr) {
		return !!cur && (cur.active === fr || !!cur.cmp && cur.cmp.frames.includes(fr));
	}
	function destroyBoardFrame(fr) {
		if (fr.dispose) {
			fr.dispose();
			delete fr.dispose;
		}
		delete fr.requestMeasure;
		delete fr.clickView;
		fr.timers.forEach(clearTimeout);
		fr.timers.length = 0;
		if (fr.prevWrap) {
			const prevIfr = fr.prevWrap.querySelector("iframe");
			if (prevIfr) prevIfr.srcdoc = "";
		}
		[
			fr.wrap,
			fr.prevWrap,
			fr.panLayer
		].forEach((node) => {
			if (node && node.parentNode) node.parentNode.removeChild(node);
		});
		fr.loaded = false;
		fr.rects = {};
		delete fr.prevWrap;
		delete fr.panLayer;
		delete fr.fitEl;
	}
	function makeBoardFrame(ctx, cid, file, host, prefix = "", variant) {
		const cur = ctx.cur;
		const key = prefix + cid + "/" + file;
		if (cur.frames[key]) return cur.frames[key];
		const b = boardDef(ctx.data, cid, file);
		const c = canvasDef(ctx.data, cid);
		const nonce = createPreviewNonce();
		const wrap = div("fb-board");
		const ifr = h("iframe", {
			title: b.title + " · " + c.title,
			scrolling: "no",
			sandbox: PREVIEW_SANDBOX
		});
		setSize(wrap, b.w, b.h);
		setSize(ifr, b.w, b.h);
		const svg = svgEl("svg", {
			class: "fb-ov",
			width: b.w,
			height: b.h,
			viewBox: "0 0 " + b.w + " " + b.h,
			"aria-hidden": "true"
		});
		wrap.appendChild(ifr);
		wrap.appendChild(svg);
		wrap.hidden = true;
		host.appendChild(wrap);
		const fr = {
			key,
			cid,
			file,
			b,
			wrap,
			ifr,
			svg,
			nonce,
			loaded: false,
			rects: {},
			failed: false,
			timers: [],
			ready: Promise.resolve(false),
			...variant ? { variant } : {}
		};
		cur.frames[key] = fr;
		let disposed = false;
		let readyDone = false;
		let readyTimer = null;
		let measureSeq = 0;
		const waiters = [];
		const flushWaiters = (ackSeq, clicked = false, forceAll = false) => {
			for (let i = waiters.length - 1; i >= 0; i--) {
				const w = waiters[i];
				if (forceAll ? true : w.exact ? ackSeq === w.seq : ackSeq === void 0 || ackSeq >= w.seq) {
					clearTimeout(w.timer);
					waiters.splice(i, 1);
					w.resolve(!forceAll && ackSeq === w.seq ? clicked : false);
				}
			}
		};
		let resolveReady;
		fr.ready = new Promise((resolve) => {
			resolveReady = resolve;
		});
		const detachListeners = () => {
			if (readyTimer) {
				clearTimeout(readyTimer);
				readyTimer = null;
			}
			window.removeEventListener("message", onMsg);
			ifr.removeEventListener("load", onLoad);
		};
		const finishReady = (ok) => {
			if (readyDone) return;
			readyDone = true;
			fr.loaded = ok;
			fr.failed = !ok;
			if (readyTimer) {
				clearTimeout(readyTimer);
				readyTimer = null;
			}
			if (!ok) detachListeners();
			resolveReady(ok);
		};
		const startReadyDeadline = () => {
			if (disposed || readyDone) return;
			if (!readyTimer) readyTimer = setTimeout(() => {
				if (!readyDone) finishReady(false);
			}, READY_TIMEOUT_MS$1);
			postBridgeCommand(ifr.contentWindow, nonce, { type: "measure" });
		};
		const onLoad = () => {
			startReadyDeadline();
		};
		const onMsg = (e) => {
			if (disposed) return;
			if (!ctx.cur || ctx.cur.frames[key] !== fr) {
				fr.dispose?.();
				return;
			}
			if (isBootedMessage(e, ifr.contentWindow)) {
				startReadyDeadline();
				return;
			}
			const msg = parseBridgeMessage(e, ifr.contentWindow, nonce);
			if (!msg) return;
			if (msg.type === "navigate") {
				if (!fr.variant && isFrameShown(ctx.cur, fr) && boardDef(ctx.data, fr.cid, msg.href)) ctx.showBoard(fr.cid, msg.href);
				return;
			}
			fr.rects = msg.rects;
			flushWaiters(msg.seq, msg.clicked === true);
			if (!readyDone && msg.ready) {
				finishReady(true);
				return;
			}
			if (fr.loaded && isFrameShown(ctx.cur, fr)) measureFrame(ctx.cur, fr);
		};
		const sendAndWait = (command, exact, timeoutMs) => {
			if (disposed || !fr.loaded) return Promise.resolve(false);
			if (!postBridgeCommand(ifr.contentWindow, nonce, command)) return Promise.resolve(false);
			return new Promise((resolve) => {
				const waiter = {
					seq: command.seq,
					exact,
					resolve,
					timer: setTimeout(() => {
						const idx = waiters.indexOf(waiter);
						if (idx >= 0) waiters.splice(idx, 1);
						resolve(false);
					}, timeoutMs)
				};
				waiters.push(waiter);
			});
		};
		fr.requestMeasure = () => sendAndWait({
			type: "measure",
			seq: ++measureSeq
		}, false, MEASURE_WAIT_MS).then(() => {});
		fr.clickView = (selector) => sendAndWait({
			type: "clickView",
			selector,
			seq: ++measureSeq
		}, true, CLICK_VIEW_WAIT_MS);
		fr.dispose = () => {
			if (disposed) return;
			disposed = true;
			detachListeners();
			flushWaiters(void 0, false, true);
			finishReady(false);
			ifr.srcdoc = "";
		};
		on(window, "message", onMsg);
		on(ifr, "load", onLoad);
		ctx.loader.loadBoardHtml(c, file).then((srcdoc) => {
			if (disposed || !ctx.cur || ctx.cur.frames[key] !== fr) return;
			ifr.srcdoc = injectPreviewBridge(srcdoc, {
				nonce,
				bw: b.w,
				bh: b.h,
				hasViews: !!(b.views && b.views.length > 0),
				canNavigate: !fr.variant
			});
		}).catch(() => {
			finishReady(false);
		});
		return fr;
	}
	/**
	* A board with views (tabs of one page): an element that belongs to a view needs that view open first.
	* The view's `click` selector is pressed inside the sandboxed board once, then the board is measured again.
	*/
	function openBoardView(ctx, fr, it) {
		const view = it.recs && it.recs[0] && it.recs[0].view;
		if (!view || !fr.loaded || fr.view === view || !fr.clickView) return Promise.resolve();
		const board = boardDef(ctx.data, fr.cid, fr.file);
		const v = board && board.views && board.views.find((x) => x.id === view);
		if (!v || !v.click) return Promise.resolve();
		return fr.clickView(v.click).then((clicked) => {
			if (!clicked) return;
			fr.view = view;
			return sleep(ctx.rm ? 60 : 250).then(() => fr.requestMeasure ? fr.requestMeasure() : Promise.resolve());
		});
	}
	/** Scrolls the item's element into view when it is off screen inside a scrolling board. */
	function revealItem(ctx, fr, it) {
		const rec = it.recs[0];
		const q = rec ? pickInstance(fr, rec) : null;
		if (!rec || !q || hits(fr, q)) return Promise.resolve();
		if (instances(fr, rec).length === 1 && q.x >= 0 && q.y >= 0 && q.x + q.w <= fr.b.w && q.y + q.h <= fr.b.h) return Promise.resolve();
		if (!postBridgeCommand(fr.ifr.contentWindow, fr.nonce, {
			type: "reveal",
			key: String(rec.order),
			inst: q.inst,
			smooth: !ctx.rm
		})) return Promise.resolve();
		return sleep(ctx.rm ? 80 : 550).then(() => fr.requestMeasure ? fr.requestMeasure() : Promise.resolve());
	}
	// packages/design-preview/src/still-preview.ts
	var READY_TIMEOUT_MS = 9e3;
	/**
	* A still preview of a feature on its board, without opening the full viewer:
	* picks the board with most of its elements (the chosen way, else the first not rejected),
	* zooms to them and outlines them. Nothing in it can be pressed.
	*/
	function renderStillPreview(data, opts, loader, id, host, options) {
		if (!data || !countBindings(data, id) || !host) return null;
		const recs = recsFor(data, id, defaultVariant(data, opts, id));
		const by = {};
		recs.forEach((r) => {
			const k = r.canvas + "\n" + r.board;
			(by[k] = by[k] || []).push(r);
		});
		const keys = Object.keys(by).sort((a, b) => {
			const la = by[a];
			const lb = by[b];
			const x = la[0];
			const y = lb[0];
			return lb.length - la.length || boardRank(data, x.canvas, x.board) - boardRank(data, y.canvas, y.board);
		});
		const mine = keys[0] ? by[keys[0]] : void 0;
		const firstRec = mine && mine[0];
		if (!mine || !firstRec) return null;
		const cid = firstRec.canvas;
		const file = firstRec.board;
		const b = boardDef(data, cid, file);
		const c = canvasDef(data, cid);
		if (!b || !c) return null;
		let dead = false;
		const nonce = createPreviewNonce();
		const H = options && options.height || 220;
		const stage = div("fb-prev-stage");
		const ifr = h("iframe", {
			title: "",
			scrolling: "no",
			tabindex: "-1",
			"aria-hidden": "true",
			sandbox: PREVIEW_SANDBOX
		});
		setSize(ifr, b.w, b.h);
		const svg = svgEl("svg", {
			class: "fb-prev-ov",
			width: b.w,
			height: b.h,
			viewBox: "0 0 " + b.w + " " + b.h,
			"aria-hidden": "true"
		});
		stage.appendChild(ifr);
		stage.appendChild(svg);
		const waitEl = div("fb-prev-wait", null, [tr("Loading the design…")]);
		const frame = div("fb-prev-frame", null, [stage, waitEl]);
		frame.style.height = H + "px";
		const box = h("figure", {
			class: "fb-prev",
			role: "img",
			"aria-label": tr("How it looks on " + b.title)
		}, [frame, h("figcaption", { class: "fb-prev-cap" }, [b.title + (keys.length > 1 ? " · " + tr("and " + (keys.length - 1) + " more") : "")])]);
		host.appendChild(box);
		const place = (x1, y1, x2, y2) => {
			const W = frame.clientWidth || 320;
			const m = Math.max(40, Math.max(x2 - x1, y2 - y1) * .35);
			const px1 = Math.max(0, x1 - m);
			const py1 = Math.max(0, y1 - m);
			const px2 = Math.min(b.w, x2 + m);
			const py2 = Math.min(b.h, y2 + m);
			const sc = Math.min(W / (px2 - px1), H / (py2 - py1), 1);
			const cx = (px1 + px2) / 2;
			const cy = (py1 + py2) / 2;
			const tx = Math.min(0, Math.max(W - b.w * sc, W / 2 - cx * sc));
			const ty = Math.min(0, Math.max(H - b.h * sc, H / 2 - cy * sc));
			stage.style.transform = "translate(" + tx + "px," + ty + "px) scale(" + sc + ")";
			svg.setAttribute("stroke-width", String(Math.max(2, 2.5 / sc)));
		};
		const show = (rects) => {
			while (svg.firstChild) svg.removeChild(svg.firstChild);
			const want = {};
			mine.forEach((r) => {
				want[String(r.order)] = 1;
			});
			let x1 = 1e400;
			let y1 = 1e400;
			let x2 = -1e400;
			let y2 = -1e400;
			Object.keys(want).forEach((k) => {
				const list = rects[k] || [];
				for (let i = 0; i < list.length; i++) {
					const q = list[i];
					const right = q.x + q.w;
					const bottom = q.y + q.h;
					if (q.w < 1 || q.h < 1 || right < 0 || bottom < 0 || q.x > b.w || q.y > b.h) continue;
					svg.appendChild(svgEl("rect", {
						class: "fb-prev-box",
						x: q.x - 4,
						y: q.y - 4,
						width: q.w + 8,
						height: q.h + 8,
						rx: 6
					}));
					x1 = Math.min(x1, q.x);
					y1 = Math.min(y1, q.y);
					x2 = Math.max(x2, right);
					y2 = Math.max(y2, bottom);
				}
			});
			if (!isFinite(x1)) {
				x1 = 0;
				y1 = 0;
				x2 = b.w;
				y2 = b.h;
			}
			place(x1, y1, x2, y2);
			box.classList.add("is-ready");
		};
		let failTimer = null;
		let showTimer = null;
		let latestRects = Object.create(null);
		let showScheduled = false;
		const detach = () => {
			if (failTimer) {
				clearTimeout(failTimer);
				failTimer = null;
			}
			window.removeEventListener("message", onMsg);
			ifr.removeEventListener("load", onLoad);
		};
		const startDeadline = () => {
			if (dead || showScheduled) return;
			if (!failTimer) failTimer = setTimeout(() => {
				if (dead || showScheduled) return;
				detach();
				box.classList.add("is-failed");
				waitEl.textContent = tr("The design did not load here; open it on the design.");
			}, READY_TIMEOUT_MS);
			postBridgeCommand(ifr.contentWindow, nonce, { type: "measure" });
		};
		const onLoad = () => {
			startDeadline();
		};
		const onMsg = (e) => {
			if (dead) return;
			if (isBootedMessage(e, ifr.contentWindow)) {
				startDeadline();
				return;
			}
			const msg = parseBridgeMessage(e, ifr.contentWindow, nonce);
			if (!msg || msg.type !== "measure") return;
			latestRects = msg.rects;
			if (msg.ready && !showScheduled) {
				showScheduled = true;
				if (failTimer) {
					clearTimeout(failTimer);
					failTimer = null;
				}
				showTimer = setTimeout(() => {
					if (dead) return;
					detach();
					show(latestRects);
				}, 250);
			}
		};
		on(window, "message", onMsg);
		on(ifr, "load", onLoad);
		const viewDef = firstRec.view && b.views ? b.views.find((x) => x.id === firstRec.view) : void 0;
		loader.loadBoardHtml(c, file).then((srcdoc) => {
			if (dead) return;
			ifr.srcdoc = injectPreviewBridge(srcdoc, {
				nonce,
				bw: b.w,
				bh: b.h,
				hasViews: false,
				canNavigate: false,
				...viewDef && viewDef.click ? { viewSelector: viewDef.click } : {}
			});
		}).catch(() => {
			if (dead) return;
			detach();
			box.classList.add("is-failed");
			waitEl.textContent = tr("The design did not load here.");
		});
		return {
			board: b.title,
			destroy: () => {
				dead = true;
				detach();
				if (showTimer) clearTimeout(showTimer);
				ifr.srcdoc = "";
				if (box.parentNode) box.parentNode.removeChild(box);
			}
		};
	}
	// packages/design-preview/src/walkthrough-player.ts
	function captionFor(it, action, q) {
		const rec = it.recs[0];
		const c = it.note ? it.note : action === "select" ? it.label : action === "click" ? tr((q && q.isLink ? "Open" : "Press") + " “" + it.label + "”") : rec && rec.tag === "textarea" ? tr("Write in “" + it.label + "”") : it.label;
		return it.prefix ? it.prefix + " — " + c : c;
	}
	function stepCaption(ctx, it, action, q) {
		const cur = ctx.cur;
		const ui = ctx.ui;
		const n = cur.steps.indexOf(it);
		const where = shortTitle(ctx.data, it.canvas, it.board) + (it.variant && variantsOf(ctx.data, cur.fid).length > 1 ? " · " + variantTitle(ctx.data, cur.fid, it.variant) : "");
		const pos = n < 0 ? it.step != null ? "Step " + it.step : "Bound element" : (it.step != null ? "Step " : "Element ") + (n + 1) + " of " + cur.steps.length;
		ui.capMeta.textContent = tr(pos) + " · " + where;
		ui.cap.textContent = captionFor(it, action, q);
	}
	function overviewCaption(ctx) {
		const cur = ctx.cur;
		const ui = ctx.ui;
		const st = cur.steps.some((x) => x.step != null) ? new Set(cur.steps.map((x) => x.step)).size : 0;
		ui.capMeta.textContent = tr("Overview");
		ui.cap.textContent = tr(st ? "Every bound element is outlined. Press Play to walk through " + st + (st === 1 ? " step" : " steps") + "." : "Every bound element is outlined. This feature has no walkthrough steps; Tour visits each element.");
	}
	function performAction(fr, key, q, action) {
		postBridgeCommand(fr.ifr.contentWindow, fr.nonce, {
			type: "action",
			key,
			inst: q.inst,
			action
		});
	}
	// packages/design-preview/src/engine.ts
	var HASH = "design-";
	function createDesignPreviewEngine(fetchFn) {
		let runId = 0;
		let sessionToken = 0;
		let hashListening = false;
		let resizeListening = false;
		const ctx = {
			data: null,
			ui: null,
			cur: null,
			seq: null,
			opts: {},
			rm: isReducedMotion(),
			loader: createRuntimeLoader(() => ctx.data, fetchFn),
			open,
			showBoard,
			setZoom,
			renderZoom
		};
		function renderZoom() {
			renderZoomControls(ctx);
		}
		function fit() {
			fitSession(ctx);
		}
		function setZoom(t) {
			if (!ctx.cur || !ctx.cur.cmp) return;
			ctx.cur.cmp.t = Math.max(0, Math.min(1, Math.round(t * 100) / 100));
			ctx.cur.cmp.frames.forEach((fr) => {
				fr.pan = null;
				fr.userPanned = false;
			});
			fit();
		}
		function renderTabs() {
			if (!ctx.ui || !ctx.cur) return;
			renderBoardTabs(ctx, (cid, file) => {
				pause();
				setFocus(null);
				showBoard(cid, file);
			});
		}
		function renderRail() {
			if (!ctx.ui || !ctx.cur) return;
			renderElementRail(ctx, (it) => {
				if (!ctx.cur || !ctx.ui) return;
				pause();
				if (ctx.cur.cmp) {
					setFocus([it.i]);
					stepCaption(ctx, it, null, null);
					return;
				}
				const idx = ctx.cur.steps.indexOf(it);
				if (idx >= 0) ctx.cur.stepIdx = idx;
				showBoard(it.canvas, it.board).then(() => ctx.cur && ctx.cur.active ? revealItem(ctx, ctx.cur.active, it) : Promise.resolve()).then(() => {
					if (!ctx.cur || !ctx.ui) return;
					setFocus([it.i]);
					stepCaption(ctx, it, null, null);
					renderPlayerControls(ctx);
				});
			}, (index) => {
				if (!ctx.cur) return;
				ctx.cur.hover = index;
				redrawSession(ctx.cur);
			});
		}
		function setFocus(list) {
			if (!ctx.cur) return;
			ctx.cur.focus = list;
			renderRail();
			redrawSession(ctx.cur);
		}
		function syncBeforeBtn() {
			if (!ctx.cur || !ctx.cur.active || !ctx.ui) return;
			const fr = ctx.cur.active;
			ctx.loader.prevOf(fr.cid, fr.file).then((p) => {
				if (!ctx.cur || ctx.cur.active !== fr || !ctx.ui) return;
				ctx.ui.before.hidden = !p;
				ctx.ui.before.setAttribute("aria-pressed", String(!!ctx.cur.before));
				ctx.ui.before.textContent = tr(ctx.cur.before ? "Back to the current design" : "Before the last change");
			});
		}
		function showBefore(onFlag) {
			if (!ctx.cur || !ctx.cur.active || !ctx.ui) return;
			const fr = ctx.cur.active;
			if (!onFlag) {
				ctx.cur.before = false;
				if (fr.prevWrap) fr.prevWrap.hidden = true;
				fr.wrap.hidden = false;
				fit();
				overviewCaption(ctx);
				syncBeforeBtn();
				return;
			}
			pause();
			ctx.loader.prevOf(fr.cid, fr.file).then((p) => {
				if (!p || !ctx.cur || ctx.cur.active !== fr || !ctx.ui) return;
				if (!fr.prevWrap) {
					const c = canvasDef(ctx.data, fr.cid);
					const w = div("fb-board");
					const i = h("iframe", {
						title: tr("Before the last change: " + fr.b.title),
						scrolling: "no",
						sandbox: PREVIEW_SANDBOX
					});
					setSize(w, fr.b.w, fr.b.h);
					setSize(i, fr.b.w, fr.b.h);
					w.appendChild(i);
					ctx.ui.fit.appendChild(w);
					fr.prevWrap = w;
					(c.kind === "html" ? Promise.resolve("") : ctx.loader.getRuntime()).then((rt) => {
						if (!ctx.cur || ctx.cur.active !== fr || fr.prevWrap !== w) return;
						i.srcdoc = injectStorageShim(withRuntime(p.html, rt, c.runtimeRef));
					});
				}
				ctx.cur.before = true;
				fr.wrap.hidden = true;
				fr.prevWrap.hidden = false;
				fit();
				ctx.ui.capMeta.textContent = tr("Before the last design change" + (p.at ? " · replaced " + p.at.slice(0, 10) : ""));
				ctx.ui.cap.textContent = tr("The board as it was before the last change. Outlines show on the current design only.");
				syncBeforeBtn();
			});
		}
		function showBoard(cid, file) {
			if (!ctx.cur || !ctx.ui) return Promise.resolve();
			const fr = makeBoardFrame(ctx, cid, file, ctx.ui.fit);
			ctx.cur.before = false;
			ctx.cur.zoomTo = null;
			Object.keys(ctx.cur.frames).forEach((k) => {
				const f = ctx.cur.frames[k];
				f.wrap.hidden = f !== fr;
				if (f.prevWrap) f.prevWrap.hidden = true;
			});
			ctx.cur.active = fr;
			renderTabs();
			fit();
			ctx.ui.loading.hidden = false;
			ctx.ui.loading.textContent = tr("Loading " + fr.b.title + "…");
			ctx.ui.failed.hidden = true;
			return fr.ready.then((ok) => {
				if (!ctx.cur || ctx.cur.active !== fr || !ctx.ui) return;
				ctx.ui.loading.hidden = true;
				syncBeforeBtn();
				if (!ok) {
					ctx.ui.failed.hidden = false;
					return;
				}
				measureFrame(ctx.cur, fr);
				const views = ctx.cur.items.filter((it) => it.canvas === cid && it.board === file).map((it) => it.recs[0] && it.recs[0].view || "");
				const firstView = views[0];
				if (views.length && firstView && views.every((v) => v === firstView)) return openBoardView(ctx, fr, { recs: [{ view: firstView }] });
			});
		}
		function resetFrames() {
			if (!ctx.cur) return Promise.resolve();
			Object.keys(ctx.cur.frames).forEach((k) => destroyBoardFrame(ctx.cur.frames[k]));
			ctx.cur.frames = {};
			ctx.cur.active = null;
			ctx.cur.stepIdx = null;
			const first = ctx.cur.steps[0] || ctx.cur.items[0];
			return first ? showBoard(first.canvas, first.board) : Promise.resolve();
		}
		function goStep(i, act, my) {
			const it = ctx.cur && ctx.cur.steps[i];
			if (!ctx.cur || !ctx.ui || !it) return Promise.resolve();
			if (ctx.cur.before) showBefore(false);
			ctx.cur.stepIdx = i;
			return showBoard(it.canvas, it.board).then(() => {
				if (my !== runId || !ctx.cur || !ctx.cur.active) return;
				const fr = ctx.cur.active;
				return openBoardView(ctx, fr, it).then(() => revealItem(ctx, fr, it)).then(() => {
					if (my !== runId || !ctx.cur || !ctx.ui) return;
					ctx.cur.zoomTo = {
						fr,
						it
					};
					fit();
					let action = act ? actionOf(it, fr) : null;
					let q = action && it.recs[0] ? pickInstance(fr, it.recs[0]) : null;
					if (!q) action = null;
					setFocus([it.i]);
					stepCaption(ctx, it, action, q);
					renderPlayerControls(ctx);
					const item = ctx.ui.list.querySelector("[data-i=\"" + it.i + "\"]");
					if (item && item.scrollIntoView) item.scrollIntoView({ block: "nearest" });
					if (!action || !q || !it.recs[0]) return;
					const actionKey = String(it.recs[0].order);
					return sleep(ctx.rm ? 500 : 1100).then(() => {
						if (my !== runId || !ctx.cur || !q) return;
						q = (it.recs[0] ? pickInstance(fr, it.recs[0]) : null) || q;
						ctx.cur.press = {
							fr,
							x: q.x + q.w / 2,
							y: q.y + q.h / 2
						};
						drawFrameOverlay(ctx.cur, fr);
						performAction(fr, actionKey, q, action);
						return sleep(ctx.rm ? 150 : 500).then(() => {
							if (!ctx.cur) return;
							ctx.cur.press = null;
							if (ctx.cur.active) {
								measureFrame(ctx.cur, ctx.cur.active);
								ctx.cur.active.requestMeasure?.();
							}
						});
					});
				});
			});
		}
		function pause() {
			runId++;
			if (ctx.cur && ctx.ui) {
				ctx.cur.playing = false;
				renderPlayerControls(ctx);
			}
		}
		function play() {
			if (!ctx.cur || !ctx.ui) return;
			if (ctx.cur.playing) {
				pause();
				return;
			}
			const my = ++runId;
			ctx.cur.playing = true;
			renderPlayerControls(ctx);
			const start = ctx.cur.stepIdx == null || ctx.cur.stepIdx >= ctx.cur.steps.length - 1 ? -1 : ctx.cur.stepIdx;
			(start === -1 && ctx.cur.stepIdx != null ? resetFrames() : Promise.resolve()).then(() => {
				let i = start + 1;
				function next() {
					if (my !== runId || !ctx.cur || !ctx.ui) return;
					if (i >= ctx.cur.steps.length) {
						ctx.cur.playing = false;
						ctx.ui.cap.textContent = tr("Done · " + ctx.cur.steps.length + (ctx.cur.steps.length === 1 ? " step" : " steps") + ". Play again, or click any element on the right.");
						renderPlayerControls(ctx);
						return;
					}
					goStep(i, true, my).then(() => sleep(ctx.rm ? 1600 : 1500)).then(() => {
						i++;
						next();
					});
				}
				next();
			});
		}
		function stepBy(d) {
			if (!ctx.cur) return;
			pause();
			const i = ctx.cur.stepIdx == null ? 0 : ctx.cur.stepIdx + d;
			if (i < 0 || i >= ctx.cur.steps.length) return;
			goStep(i, d > 0, runId);
		}
		function showCompare() {
			if (!ctx.cur || !ctx.cur.cmp || !ctx.ui) return;
			const cmp = ctx.cur.cmp;
			ctx.ui.fit.hidden = true;
			ctx.ui.loading.hidden = true;
			ctx.ui.failed.hidden = true;
			ctx.ui.split.hidden = false;
			ctx.ui.split.textContent = "";
			cmp.frames = [];
			const names = [cmp.a, cmp.b];
			mountComparePanes(ctx, names).forEach((pane, k) => {
				if (!ctx.cur || !ctx.cur.cmp) return;
				const name = pane.name || names[k] || "";
				const fitEl = pane.fitHost;
				const errorHost = pane.errorHost;
				const boards = boardsFor(ctx.data, ctx.cur.fid, name);
				const variantItems = itemsFor(ctx.data, ctx.cur.fid, name);
				const b0 = boards.find((x) => variantItems.some((it) => it.variant === name && it.canvas === x.canvas && it.board === x.board)) || boards[0];
				if (!b0) {
					errorHost.appendChild(h("p", {
						class: "fb-pfail",
						text: tr("No design board is bound to this way.")
					}));
					return;
				}
				const fr = makeBoardFrame(ctx, b0.canvas, b0.board, fitEl, "v" + k + ":", name);
				fr.fitEl = fitEl;
				fr.wrap.hidden = false;
				fr.panLayer = createPanLayer(ctx, fr);
				fitEl.appendChild(fr.panLayer);
				ctx.cur.cmp.frames.push(fr);
				fr.ready.then((ok) => {
					if (!ctx.cur || !ctx.cur.cmp || !ctx.cur.cmp.frames.includes(fr)) return;
					if (!ok) {
						errorHost.appendChild(h("p", {
							class: "fb-pfail",
							text: tr("This board did not render here.")
						}));
						fit();
						return;
					}
					measureFrame(ctx.cur, fr);
					const first = ctx.cur.items.find((it) => it.variant === name && it.canvas === fr.cid && it.board === fr.file);
					(first ? revealItem(ctx, fr, first) : Promise.resolve()).then(() => {
						if (ctx.cur && ctx.cur.cmp) fit();
					});
				});
			});
			requestAnimationFrame(fit);
			ctx.ui.capMeta.textContent = tr("Comparing " + variantTitle(ctx.data, ctx.cur.fid, cmp.a) + " and " + variantTitle(ctx.data, ctx.cur.fid, cmp.b));
			ctx.ui.cap.textContent = tr("Each way is zoomed to its own elements. Zoom out to see both whole boards; drag or scroll to move one. Play one to walk through it.");
		}
		function ensureChrome() {
			if (!ctx.ui) {
				const ui = ctx.ui = buildViewerChrome();
				on(ui.close, "click", () => closeView());
				on(ui.seqPrev, "click", () => seqGo(-1, ui.seqPrev));
				on(ui.before, "click", () => {
					if (ctx.cur) showBefore(!ctx.cur.before);
				});
				on(ui.seqNext, "click", () => seqGo(1, ui.seqNext));
				on(ui.zoomWhole, "click", () => setZoom(0));
				on(ui.zoomOut, "click", () => {
					if (ctx.cur && ctx.cur.cmp) setZoom(ctx.cur.cmp.t - .25);
				});
				on(ui.zoomIn, "click", () => {
					if (ctx.cur && ctx.cur.cmp) setZoom(ctx.cur.cmp.t + .25);
				});
				on(ui.zoomFeat, "click", () => setZoom(1));
				on(ui.play, "click", play);
				on(ui.prev, "click", () => stepBy(-1));
				on(ui.next, "click", () => stepBy(1));
				on(ui.reset, "click", () => {
					if (!ctx.cur || ctx.cur.cmp) return;
					pause();
					ctx.cur.focus = null;
					resetFrames().then(() => {
						if (!ctx.cur || !ctx.ui) return;
						overviewCaption(ctx);
						renderRail();
						renderPlayerControls(ctx);
					});
				});
				on(ui.root, "keydown", ((e) => {
					const k = e.key;
					if (k === "Escape") {
						e.preventDefault();
						closeView();
						return;
					}
					if (k === "Tab") {
						trapDialogFocus(ui.root, e);
						return;
					}
					if (isField(e.target)) return;
					const cmp = ctx.cur && ctx.cur.cmp;
					if (!cmp && (k === "ArrowRight" || k === "ArrowLeft")) {
						e.preventDefault();
						stepBy(k === "ArrowRight" ? 1 : -1);
					} else if (cmp && (k === "-" || k === "_")) {
						e.preventDefault();
						setZoom(cmp.t - .25);
					} else if (cmp && (k === "=" || k === "+")) {
						e.preventDefault();
						setZoom(cmp.t + .25);
					} else if (cmp && (k === "0" || k === "f" || k === "F")) {
						e.preventDefault();
						setZoom(k === "0" ? 0 : 1);
					} else if (k === "]" || k === "[") {
						e.preventDefault();
						seqGo(k === "]" ? 1 : -1);
					}
				}));
			}
			if (!resizeListening) {
				resizeListening = true;
				on(window, "resize", () => {
					if (ctx.cur) fit();
				});
			}
			return ctx.ui;
		}
		function teardown() {
			runId++;
			if (!ctx.cur) return;
			const prev = ctx.cur;
			ctx.cur = null;
			Object.keys(prev.frames).forEach((k) => destroyBoardFrame(prev.frames[k]));
			prev.frames = {};
			prev.active = null;
			if (prev.cmp) prev.cmp.frames = [];
			if (prev.compareUnmount) {
				prev.compareUnmount();
				delete prev.compareUnmount;
			}
			if (ctx.ui) {
				ctx.ui.vbar.textContent = "";
				ctx.ui.tabs.textContent = "";
				ctx.ui.list.textContent = "";
				ctx.ui.split.textContent = "";
				ctx.ui.fit.textContent = "";
			}
		}
		function seqGo(d, btn) {
			if (!ctx.seq || !ctx.cur) return;
			const j = ctx.seq.indexOf(ctx.cur.fid) + d;
			if (j < 0 || j >= ctx.seq.length) return;
			const nextId = ctx.seq[j];
			if (!nextId) return;
			open(nextId);
			if (btn && !btn.disabled) btn.focus();
		}
		function open(id, options) {
			if (!ctx.data || !ctx.data.bindings[id]) return false;
			const openOpts = options || {};
			const chrome = ensureChrome();
			const keep = ctx.cur ? {
				lastFocus: ctx.cur.lastFocus,
				scrollY: ctx.cur.scrollY,
				prevHash: ctx.cur.prevHash,
				zoom: ctx.cur.cmp ? ctx.cur.cmp.t : null
			} : null;
			if (ctx.cur) teardown();
			const f = ctx.data.features[id] || {
				name: id,
				area: "",
				phase: ""
			};
			const vs = variantsOf(ctx.data, id);
			const names = vs.map((v) => v.name);
			const variant = vs.length ? openOpts.variant && names.includes(openOpts.variant) ? openOpts.variant : defaultVariant(ctx.data, ctx.opts, id) : "";
			let cmp = null;
			if (openOpts.compare && vs.length >= 2) {
				const other = names.find((n) => n !== variant && variantState(ctx.data, ctx.opts, id, n) !== "rejected") || names.find((n) => n !== variant);
				let pair = Array.isArray(openOpts.compare) ? openOpts.compare.slice(0, 2) : [variant, other || ""];
				if (pair.length !== 2 || !pair[0] || !pair[1] || !names.includes(pair[0]) || !names.includes(pair[1]) || pair[0] === pair[1]) pair = [variant, other || ""];
				if (pair[0] && pair[1]) cmp = {
					a: pair[0],
					b: pair[1],
					frames: [],
					t: keep && keep.zoom != null ? keep.zoom : 1
				};
			}
			const items = cmp ? itemsFor(ctx.data, id, "").filter((it) => !it.variant || it.variant === cmp.a || it.variant === cmp.b) : itemsFor(ctx.data, id, variant);
			items.forEach((it, k) => {
				it.i = k;
			});
			const stepped = items.filter((it) => it.step != null);
			const hashNow = location.hash.slice(1);
			ctx.cur = {
				token: ++sessionToken,
				fid: id,
				variant,
				cmp,
				items,
				steps: stepped.length ? stepped : items,
				frames: {},
				active: null,
				focus: null,
				hover: null,
				stepIdx: null,
				playing: false,
				scale: 1,
				lastFocus: keep ? keep.lastFocus : document.activeElement,
				scrollY: keep ? keep.scrollY : window.scrollY,
				prevHash: keep ? keep.prevHash : hashNow.indexOf(HASH) === 0 ? "" : hashNow
			};
			renderSequenceNav(ctx);
			showPlace(id);
			chrome.title.textContent = f.name;
			const bs = boardsFor(ctx.data, id, cmp ? "" : variant);
			const total = countBindings(ctx.data, id);
			chrome.meta.textContent = tr(total + (total === 1 ? " element" : " elements") + " · " + bs.length + (bs.length === 1 ? " board" : " boards"));
			const firstBoard = bs[0];
			const c = firstBoard ? canvasDef(ctx.data, firstBoard.canvas) : void 0;
			chrome.open.hidden = !(c && c.url);
			if (c && c.url) chrome.open.href = c.url;
			chrome.root.hidden = false;
			document.documentElement.classList.add("fb-lock");
			renderVariantBar(ctx);
			renderRail();
			renderPlayerControls(ctx);
			[
				chrome.play,
				chrome.prev,
				chrome.next,
				chrome.reset
			].forEach((b) => {
				b.hidden = !!cmp;
			});
			chrome.zoom.hidden = !cmp;
			chrome.split.hidden = !cmp;
			chrome.fit.hidden = !!cmp;
			if (cmp) {
				chrome.before.hidden = true;
				renderTabs();
				showCompare();
			} else if (firstBoard) {
				overviewCaption(ctx);
				showBoard(firstBoard.canvas, firstBoard.board);
			}
			chrome.close.focus();
			if (location.hash.slice(1) !== HASH + id) try {
				location.hash = HASH + id;
			} catch {}
			return true;
		}
		function closeView(fromHash = false) {
			if (!ctx.cur || !ctx.ui) return;
			const back = ctx.cur.lastFocus;
			const y = ctx.cur.scrollY;
			const prevHash = ctx.cur.prevHash;
			teardown();
			ctx.ui.root.hidden = true;
			document.documentElement.classList.remove("fb-lock");
			if (!fromHash && location.hash.slice(1).indexOf(HASH) === 0) try {
				history.replaceState(null, "", location.href.split("#")[0] + (prevHash ? "#" + prevHash : ""));
			} catch {}
			window.scrollTo(0, y);
			if (back && typeof back.focus === "function") back.focus();
		}
		function fromHash() {
			const hsh = location.hash.slice(1);
			if (hsh.indexOf(HASH) === 0) {
				const id = hsh.slice(7);
				if (!ctx.cur || ctx.cur.fid !== id) open(id);
			} else if (ctx.cur) closeView(true);
		}
		function init(nextData) {
			ctx.data = nextData || null;
			ctx.loader.reset();
			if (!ctx.data) return;
			if (!hashListening) {
				hashListening = true;
				on(window, "hashchange", fromHash);
			}
			fromHash();
		}
		function sequence(ids) {
			ctx.seq = ids && ids.length ? ids.filter((x) => !!(ctx.data && ctx.data.bindings[x])) : null;
			renderSequenceNav(ctx);
		}
		function register(id, meta, records) {
			if (!ctx.data || !records || !records.length) return false;
			ctx.data.bindings[id] = records;
			ctx.data.features[id] = meta || {
				name: id,
				area: "",
				phase: ""
			};
			return true;
		}
		/** The feature's area and phase, above its name. */
		function showPlace(id) {
			const { area, phase = "" } = ctx.data.features[id] || {};
			ensureChrome().eyebrow.textContent = [area, ctx.opts.phaseName ? ctx.opts.phaseName(phase, id) : phase === "-" ? "not phased" : phase && "Phase " + phase].filter(Boolean).join(" · ");
		}
		function configure(nextOpts) {
			ctx.opts = {
				...ctx.opts,
				...nextOpts
			};
			if (ctx.cur) showPlace(ctx.cur.fid);
		}
		function preview(id, host, options) {
			return renderStillPreview(ctx.data, ctx.opts, ctx.loader, id, host, options);
		}
		function state() {
			if (!ctx.cur) return null;
			return {
				id: ctx.cur.fid,
				playing: !!ctx.cur.playing,
				step: ctx.cur.stepIdx,
				steps: ctx.cur.steps.length,
				board: ctx.cur.active ? ctx.cur.active.file : null,
				ready: !!(ctx.cur.active && ctx.cur.active.loaded),
				scale: ctx.cur.active ? ctx.cur.active.scale ?? null : null,
				zoomed: !!ctx.cur.zoomed,
				compare: !!ctx.cur.cmp
			};
		}
		return {
			init,
			open,
			register,
			configure,
			variants: (id) => variantsOf(ctx.data, id),
			close: () => closeView(),
			isOpen: () => !!ctx.cur,
			withRuntime,
			preview,
			state,
			sequence,
			count: (id) => countBindings(ctx.data, id),
			steps: (id) => countSteps(ctx.data, id),
			boardsFor: (id, variant) => boardsFor(ctx.data, id, variant),
			slug
		};
	}
	// packages/design-preview/src/entry.ts
	window.FeatureBind = createDesignPreviewEngine();
})();
