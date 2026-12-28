import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { api, Config, Fresh, Preset, Snapshot } from "./api";
import { Icon } from "./icons";

function Toggle({ on, set, label, hint }: { on: boolean; set: (v: boolean) => void; label: string; hint: string }) {
  return (
    <button className="row" role="switch" aria-checked={on} onClick={() => set(!on)}>
      <span className="row-text">
        <span>{label}</span>
        <small>{hint}</small>
      </span>
      <span className={`switch ${on ? "on" : ""}`} />
    </button>
  );
}

export function Choice<T extends string>({ value, set, options }: { value: T; set: (v: T) => void; options: [T, string][] }) {
  return (
    <div className="choice" role="radiogroup">
      {options.map(([v, l]) => (
        <button type="button" key={v} role="radio" aria-checked={v === value} className={v === value ? "on" : ""} onClick={() => set(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

function Provider({ p, snap, save, refresh }: { p: Preset; snap: Snapshot; save: (c: Config) => Promise<void>; refresh: () => Promise<void> }) {
  const { config } = snap;
  const [open, setOpen] = useState(false);
  const [key, setKey] = useState("");
  const [base, setBase] = useState(config.bases[p.id] ?? "");
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<{ ok: boolean; text: string } | null>(null);
  const on = snap.connected[p.id];
  const needsBase = p.local;

  const connect = async () => {
    setBusy(true);
    setNote(null);
    try {
      const next = { ...config, bases: { ...config.bases, [p.id]: base } };
      if (needsBase) await save(next);
      const list = await api.connect(p.id, key);
      const model = config.models[p.id] || (list.length === 1 ? list[0] : list.find((m) => m === snap.tested[p.id]) ?? "");
      await save({ ...next, provider: p.id, models: { ...config.models, ...(model ? { [p.id]: model } : {}) } });
      await refresh();
      setKey("");
      setNote({ ok: true, text: model ? `已连接，正在用 ${model}。` : `已连接，有 ${list.length} 个模型可用：在输入框那里选一个。` });
    } catch (e) {
      setNote({ ok: false, text: String(e) });
    }
    setBusy(false);
  };

  return (
    <div className={`provider ${open ? "open" : ""}`}>
      <button className="row" aria-expanded={open} onClick={() => setOpen(!open)}>
        <span className="row-text">
          <span>{p.name}</span>
        </span>
        <span className={`tag ${on && !p.local ? "ok" : ""}`}>{p.local ? "在你这边运行" : on ? "已连接" : "添加密钥"}</span>
        <Icon name="down" size={16} />
      </button>
      {open && (
        <form
          className="provider-body"
          onSubmit={(e) => {
            e.preventDefault();
            connect();
          }}
        >
          {needsBase && <input aria-label="服务器地址" value={base} onChange={(e) => setBase(e.target.value)} placeholder={p.base || "https://your-server/v1"} spellCheck={false} />}
          {(!needsBase || p.id === "custom") && (
            <input
              aria-label={`${p.name} API 密钥`}
              type="password"
              autoComplete="off"
              value={key}
              onChange={(e) => setKey(e.target.value)}
              placeholder={on && !p.local ? "已保存，粘贴新密钥可替换" : p.id === "custom" ? "API 密钥（如果需要）" : "粘贴你的 API 密钥"}
            />
          )}
          <div className="provider-actions">
            <button type="submit" className="btn primary" disabled={busy || (!needsBase && !key && !on)}>
              {busy ? "检查中" : "连接"}
            </button>
            {p.key_url && (
              <button type="button" className="btn" onClick={() => api.keyPage(p.id)}>
                获取密钥 <Icon name="link" size={14} />
              </button>
            )}
            {on && !p.local && (
              <button type="button" className="btn quiet" onClick={async () => { await api.disconnect(p.id); await refresh(); setNote({ ok: true, text: "密钥已删除。" }); }}>
                删除密钥
              </button>
            )}
          </div>
          {note && <p className={note.ok ? "note" : "note bad"} role="status">{note.text}</p>}
        </form>
      )}
    </div>
  );
}

/** Adds a key for speech only. The model that does the work stays as it is. */
function VoiceKey({ options, refresh }: { options: Preset[]; refresh: () => Promise<void> }) {
  const [id, setId] = useState(options[0].id);
  const [key, setKey] = useState("");
  const [busy, setBusy] = useState(false);
  const [bad, setBad] = useState("");
  const p = options.find((o) => o.id === id) ?? options[0];
  const add = async () => {
    setBusy(true);
    setBad("");
    try {
      await api.connect(p.id, key);
      await refresh();
    } catch (e) {
      setBad(String(e));
      setBusy(false);
    }
  };
  return (
    <form className="provider-body voice-key" onSubmit={(e) => { e.preventDefault(); add(); }}>
      {options.length > 1 && <Choice value={p.id} set={setId} options={options.map((o) => [o.id, o.name.replace("Google ", "")])} />}
      <input aria-label={`${p.name} 语音 API 密钥`} type="password" autoComplete="off" value={key} onChange={(e) => setKey(e.target.value)} placeholder={`粘贴你的 ${p.name} 密钥`} />
      <div className="provider-actions">
        <button type="submit" className="btn primary" disabled={busy || !key.trim()}>{busy ? "检查中" : "开启语音"}</button>
        <button type="button" className="btn" onClick={() => api.keyPage(p.id)}>获取密钥 <Icon name="link" size={14} /></button>
      </div>
      {bad && <p className="note bad" role="alert">{bad}</p>}
    </form>
  );
}

function About({ version, fresh }: { version: string; fresh: Fresh }) {
  const [note, setNote] = useState("");
  const look = async () => {
    setNote("检查中");
    // A quick answer would flash by and look like nothing happened.
    const wait = new Promise((r) => setTimeout(r, 500));
    try {
      await fresh.check();
      await wait;
      setNote("已是最新版本（中文版手动更新）");
    } catch (e) {
      setNote(String(e));
    }
  };
  return (
    <div className="card">
      <div className="row">
        <span className="row-text">
          <span>SkyShot {version}</span>
          <small role="status">{fresh.error || (fresh.version ? `版本 ${fresh.version} 已发布，会自动安装并打开` : note || "中文版已关闭自动更新，升级请手动安装新汉化包")}</small>
        </span>
        {fresh.version ? <button className="btn primary" disabled={fresh.percent !== null} onClick={fresh.install}>{fresh.percent !== null ? `${fresh.percent}%` : "更新"}</button>
          : <button className="btn" disabled={note === "检查中"} onClick={look}>检查更新</button>}
      </div>
    </div>
  );
}

export function Settings({ snap, save, refresh, toVoice, fresh }: { toVoice: boolean; fresh: Fresh; snap: Snapshot; save: (c: Config) => Promise<void>; refresh: () => Promise<void> }) {
  const c = snap.config;
  const set = (patch: Partial<Config>) => save({ ...c, ...patch }).then(refresh);
  const [stt, setStt] = useState(c.stt_model);
  useEffect(() => setStt(c.stt_model), [c.stt_model]);
  const speakers = snap.presets.filter((p) => p.stt || p.local);
  const name = (id: string) => snap.presets.find((p) => p.id === id)?.name ?? "";
  const picked = snap.presets.find((p) => p.id === c.stt_provider);
  const needs = picked ? (picked.stt ? [picked] : []) : ["groq", "nvidia", "openai", "google"].flatMap((id) => snap.presets.filter((p) => p.id === id));
  const brain = snap.connected[c.provider] ? name(c.provider) : "";
  const voice = useRef<HTMLElement>(null);
  useLayoutEffect(() => {
    if (toVoice) voice.current?.scrollIntoView();
  }, [toVoice]);

  return (
    <div className="settings">
      <section>
        <h2>模型</h2>
        <div className="card">
          {snap.presets.map((p) => (
            <Provider key={p.id} p={p} snap={snap} save={save} refresh={refresh} />
          ))}
        </div>
        <p className="foot">密钥保存在 {snap.key_store}，只发送给它所属的服务商。</p>
      </section>

      <section>
        <h2>行为</h2>
        <div className="card">
          <div className="row">
            <span className="row-text">
              <span>思考强度</span>
              <small>即时档遇到问题会自动加强</small>
            </span>
            <Choice value={c.effort} set={(effort) => set({ effort })} options={[["instant", "即时"], ["balanced", "均衡"], ["deep", "深入"]]} />
          </div>
          <Toggle on={c.ask_first} set={(ask_first) => set({ ask_first })} label="危险动作先问我" hint="付款、发送、删除或运行终端命令之前" />
          <Toggle on={c.vision} set={(vision) => set({ vision })} label="把截图发给模型" hint="只在按钮和输入框列表不够用时。纯文本模型请关闭" />
        </div>
      </section>

      <section ref={voice}>
        <h2>语音</h2>
        <div className="card">
          <div className="row">
            <span className="row-text">
              <span>{snap.voice_by ? "语音已就绪" : "语音需要一个语音密钥"}</span>
              <small>
                {snap.voice_by && snap.voice_by === c.provider ? `${name(snap.voice_by)} 负责听你说话并干活，一把密钥搞定。`
                  : snap.voice_by ? `${name(snap.voice_by)} 只把你的语音转成文字。${brain && `${brain} 仍然负责干活。`}`
                  : picked ? `添加你的 ${picked.name} ${picked.stt ? "密钥" : "地址（在“模型”里）"}，就能用它听语音。`
                  : brain ? `SkyShot 没法用 ${brain} 听你说话。从下面选一个添加语音专用密钥，${brain} 仍然负责干活。`
                  : "从下面选一个添加密钥，它负责把你的语音转成文字。"}
              </small>
            </span>
          </div>
          {!snap.voice_by && needs.length > 0 && <VoiceKey key={c.stt_provider} options={needs} refresh={refresh} />}
          <div className="row">
            <span className="row-text">
              <span>谁来听</span>
              <small>自动会用你已添加的、能听语音的密钥</small>
            </span>
            <select aria-label="语音识别服务商" value={c.stt_provider} onChange={(e) => set({ stt_provider: e.target.value, stt_model: "" })}>
              <option value="">自动</option>
              {speakers.map((p) => (
                <option key={p.id} value={p.id}>{p.name}</option>
              ))}
            </select>
          </div>
          {c.stt_provider && snap.voice_by && (
            <div className="row">
              <span className="row-text"><span>语音模型</span></span>
              <input aria-label="语音模型" value={stt} placeholder={snap.presets.find((p) => p.id === c.stt_provider)?.stt || "模型名称"} onChange={(e) => setStt(e.target.value)} onBlur={() => stt !== c.stt_model && set({ stt_model: stt.trim() })} spellCheck={false} />
            </div>
          )}
          <Toggle on={c.name_only} set={(name_only) => set({ name_only })} label="只听“SkyShot”唤醒" hint="适合吵闹环境。关闭时直接说话就行，模型会分辨是不是对它说的" />
          <Toggle on={c.voice_replies} set={(voice_replies) => set({ voice_replies })} label="播报结果" hint="结束时用一句话念结果。你一开口它就停" />
        </div>
      </section>

      <section>
        <h2>外观</h2>
        <div className="card">
          <div className="row">
            <span className="row-text"><span>主题</span></span>
            <Choice value={c.theme} set={(theme) => set({ theme })} options={[["system", "跟随系统"], ["dark", "深色"], ["light", "浅色"]]} />
          </div>
        </div>
      </section>

      <section>
        <h2>更新</h2>
        <About version={snap.version} fresh={fresh} />
      </section>
    </div>
  );
}
