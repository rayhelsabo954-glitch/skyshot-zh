import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { api, Fresh, Config, Outcome, RunState, Snapshot, VoicePhase } from "./api";
import { Icon } from "./icons";
import { Logo, Mood } from "./Logo";
import { Choice, Settings } from "./Settings";

interface Step { label: string; ok: boolean; ms: number }
interface Task {
  id: number;
  goal: string;
  plan: string;
  steps: Step[];
  status: Outcome | "running";
  message: string;
  ms: number;
  instant: boolean;
}
type Tab = "session" | "settings";

const secs = (ms: number) => (ms < 1000 ? `${ms} ms` : `${(ms / 1000).toFixed(1)} s`);

const STATE: Record<RunState, string> = {
  thinking: "思考中", acting: "干活中", paused: "已暂停", yielded: "轮到你了", hearing: "聆听中", approval: "等你批准",
};
const OUTCOME: Record<Outcome, string> = { done: "完成", failed: "没能完成", stopped: "已停止", question: "有问题" };

/** Must match `transition` on .shell. */
const MORPH = 280;

export default function App() {
  const [snap, setSnap] = useState<Snapshot | null>(null);
  const [tasks, setTasks] = useState<Task[]>([]);
  const [state, setState] = useState<RunState>("thinking");
  const [voice, setVoice] = useState<VoicePhase>("off");
  const [ask, setAsk] = useState("");
  const [open, setOpen] = useState(true);
  const [panel, setPanel] = useState<Tab | null>(null);
  const [seen, setSeen] = useState(true);
  const [draft, setDraft] = useState("");
  const [picker, setPicker] = useState(false);
  const [toast, setToast] = useState("");
  /** What voice last understood: null for nothing new, "" when no words came through. */
  const [heard, setHeard] = useState<string | null>(null);
  const [toVoice, setToVoice] = useState(false);
  const prompt = useRef<HTMLTextAreaElement>(null);
  const mark = useRef<HTMLDivElement>(null);
  const speak = useRef(false);

  const fresh = useFresh();
  const refresh = useCallback(async () => setSnap(await api.snapshot()), []);
  const save = useCallback(async (c: Config) => {
    setSnap((s) => s && { ...s, config: c });
    await api.saveConfig(c);
  }, []);

  /** Shrinks back to the pill. `back` returns the keyboard to the app the user came from. */
  const fold = (back: boolean) => {
    setOpen(false);
    setPanel(null);
    setPicker(false);
    api.steering(false, back);
  };
  const type = () => {
    setPanel(null);
    setOpen(true);
    setSeen(true);
    api.steering(true, false);
  };
  const show = (tab: Tab, voice = false) => {
    setPicker(false);
    setToVoice(voice);
    setPanel(tab);
    api.steering(true, false);
  };

  useEffect(() => {
    refresh();
    const patch = (f: (t: Task) => Task) => setTasks((l) => (l.length ? [...l.slice(0, -1), f(l[l.length - 1])] : l));
    const offs = [
      api.onEngine((e) => {
        switch (e.type) {
          case "started":
            setTasks((l) => [...l.slice(-29), { id: e.id, goal: e.goal, plan: "", steps: [], status: "running", message: "", ms: 0, instant: false }]);
            setState("thinking");
            setAsk("");
            setOpen(false);
            setPanel(null);
            setPicker(false);
            setToast("");
            setSeen(false);
            break;
          case "state":
            setState(e.state);
            if (e.state !== "approval") setAsk("");
            break;
          case "plan":
            patch((t) => ({ ...t, plan: e.text }));
            break;
          case "action":
            patch((t) => ({ ...t, steps: [...t.steps, { label: e.label, ok: e.ok, ms: e.ms }] }));
            break;
          case "steer":
            patch((t) => ({ ...t, steps: [...t.steps, { label: `你：${e.text}`, ok: true, ms: 0 }] }));
            break;
          case "approval":
            setAsk(e.question);
            break;
          case "finished":
            setAsk("");
            patch((t) => ({ ...t, status: e.status, message: e.message, ms: e.ms, instant: e.instant }));
            if (speak.current && e.message) {
              speechSynthesis.cancel();
              const utter = new SpeechSynthesisUtterance(e.message);
              utter.lang = "zh-CN";
              const zhVoice = speechSynthesis.getVoices().find((v) => v.lang.toLowerCase().startsWith("zh"));
              if (zhVoice) utter.voice = zhVoice;
              speechSynthesis.speak(utter);
            }
            break;
          case "voice":
            setVoice(e.phase);
            if (e.phase === "hearing") {
              speechSynthesis.cancel();
              setHeard(null);
            }
            else mark.current?.style.setProperty("--level", "0");
            break;
          case "level":
            mark.current?.style.setProperty("--level", String(Math.min(1, Math.max(0, e.v))));
            break;
          case "heard":
            setHeard(e.text);
            break;
          case "unnamed":
            setToast(e.name_only ? "我听到了。先喊一声“SkyShot”，我就来做。" : "这句好像不是对我说的。如果是，先喊一声“SkyShot”。");
            break;
          case "error":
            setToast(e.message);
            break;
        }
      }),
      api.onView((v) => {
        if (v === "steer") type();
        else {
          setPanel(null);
          setOpen(true);
          setSeen(true);
          refresh();
          prompt.current?.focus();
        }
      }),
    ];
    return () => offs.forEach((o) => o.then((f) => f()));
  }, []);

  useLayoutEffect(() => {
    if (!snap) return;
    speak.current = snap.config.voice_replies;
    const mq = matchMedia("(prefers-color-scheme: light)");
    const apply = () => {
      const t = snap.config.theme;
      document.documentElement.dataset.theme = t === "system" ? (mq.matches ? "light" : "dark") : t;
    };
    apply();
    mq.addEventListener("change", apply);
    return () => mq.removeEventListener("change", apply);
  }, [snap]);

  useEffect(() => {
    if (!toast) return;
    const t = setTimeout(() => setToast(""), 9000);
    return () => clearTimeout(t);
  }, [toast]);

  useEffect(() => {
    if (heard === null) return;
    const t = setTimeout(() => setHeard(null), 5000);
    return () => clearTimeout(t);
  }, [heard]);

  const task = tasks[tasks.length - 1];
  const running = task?.status === "running";
  const ended = !!task && !running && !seen;

  // A finished task stays up long enough to read. A question or a failure waits for the user.
  useEffect(() => {
    if (!ended || task.status === "failed" || task.status === "question") return;
    const t = setTimeout(() => setSeen(true), 8000 + task.message.length * 45);
    return () => clearTimeout(t);
  }, [ended, task]);

  const mode = ask ? "ask" : panel ? "panel" : open ? "card" : "pill";

  // Clicking elsewhere puts an unused card away.
  useEffect(() => {
    if (mode !== "card" || draft.trim()) return;
    const away = () => fold(false);
    addEventListener("blur", away);
    return () => removeEventListener("blur", away);
  }, [mode, draft]);

  useEffect(() => {
    if (picker || (mode !== "card" && mode !== "panel")) return;
    const key = (e: KeyboardEvent) => e.key === "Escape" && fold(true);
    addEventListener("keydown", key);
    return () => removeEventListener("keydown", key);
  }, [mode, picker]);

  useLayoutEffect(() => {
    const p = prompt.current;
    if (!p) return;
    p.style.height = "0";
    p.style.height = `${Math.min(p.scrollHeight, 136)}px`;
  }, [draft, mode, snap]);

  const mood: Mood = useMemo(() => {
    if (voice === "hearing" || voice === "transcribing") return "listen";
    if (running) return state === "thinking" ? "think" : state === "acting" ? "act" : "wait";
    if (ended) return task.status === "failed" ? "bad" : task.status === "question" ? "wait" : "good";
    return voice === "listening" || voice === "waiting" ? "listen" : "rest";
  }, [voice, running, state, ended, task]);

  const waiting = voice === "listening" && !running;
  const reply = mode === "panel" || mode === "ask" || voice === "hearing" ? "" : toast
    || (mode === "card" ? ""
      : heard ? `“${heard}”`
      : running ? (state === "yielded" ? "鼠标在你手里，我等你。" : "")
      : waiting && heard === "" ? "没听清，再说一次。"
      : ended ? task.message
      : waiting && !tasks.length ? "说出你需要什么，你停下我就开始。"
      : voice === "waiting" && !running && !tasks.length ? "先喊“SkyShot”，再说你需要什么。" : "");
  const { face, size, low } = useMorph(mode, reply, !!snap);

  if (!snap) return null;

  const send = async (text: string) => {
    if (!text.trim()) return;
    setDraft("");
    setOpen(false);
    if (running) await api.steering(false, true);
    api.submit(text);
  };
  const connected = snap.connected[snap.config.provider];
  const micOn = voice !== "off";
  const talk = () => {
    // Without a speech service, a click on the microphone leads to where one is added.
    if (!micOn && !snap.voice_by) return show("settings", true);
    if (!micOn && mode === "card" && !draft.trim()) fold(true);
    api.voice(!micOn);
  };
  const mic = (cls = "") => (
    <button type="button" className={`icon ${cls} ${micOn ? "live" : ""}`} aria-pressed={micOn} title={micOn ? "停止聆听" : "跟 SkyShot 说话"}
      onClick={talk}>
      <Icon name={micOn ? "stop" : "wave"} />
    </button>
  );

  let label = "SkyShot";
  if (voice === "hearing") label = "聆听中";
  else if (voice === "transcribing") label = "听到了";
  else if (running) label = STATE[state];
  else if (ended) label = OUTCOME[task.status as Outcome];
  else if (voice === "listening") label = "聆听中";
  else if (voice === "waiting") label = "喊“SkyShot”";
  else if (!connected) label = "去连接";
  const detail = running ? task.steps[task.steps.length - 1]?.label || task.plan || task.goal
    : ended ? [`${task.steps.length} 个动作`, secs(task.ms), task.instant && "无需模型"].filter(Boolean).join(" · ")
    : `${snap.hotkey} 打开 SkyShot`;

  let content;
  if (mode === "ask") {
    content = (
      <div className="ask-in" role="alertdialog" aria-label="需要批准" data-tauri-drag-region>
        <p>{ask}{micOn && !snap.config.name_only && <small>点按钮，或说“SkyShot，好”</small>}</p>
        <div>
          <button className="btn" onClick={() => api.approve(false)}>不要</button>
          <button className="btn primary" onClick={() => api.approve(true)}>允许</button>
        </div>
      </div>
    );
  } else if (mode === "panel") {
    content = (
      <div className="panel-in">
        <header data-tauri-drag-region>
          <Choice value={panel!} set={setPanel} options={[["session", "会话"], ["settings", "设置"]]} />
          <button className="icon" title="关闭" onClick={() => fold(true)}><Icon name="close" /></button>
        </header>
        {panel === "settings" ? <Settings snap={snap} save={save} refresh={refresh} toVoice={toVoice} fresh={fresh} />
          : <div className="feed"><History tasks={tasks} clear={() => { setTasks([]); api.forget(); }} /></div>}
      </div>
    );
  } else if (mode === "card") {
    content = (
      <form className="card-in" onSubmit={(e) => { e.preventDefault(); send(draft); }} data-tauri-drag-region>
        <textarea
          ref={prompt}
          autoFocus
          rows={1}
          aria-label={running ? "改一下 SkyShot 正在做的事" : "要 SkyShot 做什么？"}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); send(draft); } }}
          placeholder={running ? "改一下我正在做的事" : "我能帮你做什么？"}
        />
        <div className="tools" data-tauri-drag-region>
          {connected ? <ModelPicker snap={snap} save={save} open={picker} setOpen={setPicker} onPicked={() => prompt.current?.focus()} />
            : <button type="button" className="chip" onClick={() => show("settings")}>连接一个模型</button>}
          <span className="gap" data-tauri-drag-region />
          {fresh.version && !running && (
            <button type="button" className="chip fresh" title={fresh.error || `SkyShot ${fresh.version} 已发布，会自动安装并打开`} disabled={fresh.percent !== null} onClick={fresh.install}>
              {fresh.percent !== null ? `更新中 ${fresh.percent}%` : fresh.error ? "重试" : "更新"}
            </button>
          )}
          <button type="button" className="icon" title="会话和设置" onClick={() => show(connected ? "session" : "settings")}><Icon name="gear" /></button>
          {mic()}
          <button className="icon solid" title="发送" type="submit" disabled={!draft.trim()}><Icon name="send" /></button>
        </div>
      </form>
    );
  } else {
    content = (
      <div className={reply ? "talk" : ""} data-tauri-drag-region>
      <div className="pill-in" title={detail} data-tauri-drag-region>
        <div className="swap" data-tauri-drag-region>
          <strong role="status">{label}</strong>
          <span className="more">
            <button className="icon" title={running ? "打字改一下" : "打字"} onClick={type}><Icon name="type" /></button>
            {running ? (
              <>
                <button className={`icon ${micOn ? "live" : ""}`} aria-pressed={micOn} title={micOn ? "停止聆听" : "跟 SkyShot 说话"} onClick={talk}><Icon name="mic" /></button>
                <button className="icon" title={state === "paused" ? "继续" : "暂停"} onClick={() => api.pause(state !== "paused")}><Icon name={state === "paused" ? "play" : "pause"} /></button>
              </>
            ) : (
              <>
                <button className="icon" title="会话和设置" onClick={() => show(connected ? "session" : "settings")}><Icon name="gear" /></button>
                <button className="icon" title={`隐藏（${snap.hotkey} 再打开）`} onClick={() => api.hide()}><Icon name="close" /></button>
              </>
            )}
          </span>
        </div>
        {running ? <button className="icon solid" title="停止（连按两次 Esc）" onClick={() => api.stop()}><Icon name="stop" /></button> : mic("solid")}
      </div>
      {reply && <p className={`reply ${toast ? "bad" : ""}`} role={toast ? "alert" : "status"}>{reply}</p>}
      </div>
    );
  }

  return (
    <main className={low ? "low" : ""}>
      <div className={`shell ${mode}`} style={size}>
        <Logo ref={mark} mood={mood} beat={running ? task.steps.length : 0} />
        <div className="face" key={mode} ref={face}>{content}</div>
      </div>
    </main>
  );
}

/** Looks for a newer SkyShot at the start and every few hours, and installs it when asked. */
function useFresh(): Fresh {
  const [version, setVersion] = useState("");
  const [percent, setPercent] = useState<number | null>(null);
  const [error, setError] = useState("");
  const check = useCallback(async () => {
    setError("");
    setVersion((await api.updateCheck()) ?? "");
  }, []);
  const install = useCallback(async () => {
    setError("");
    setPercent(0);
    try {
      await api.updateInstall();
    } catch (e) {
      setError(String(e));
    }
    setPercent(null);
  }, []);
  useEffect(() => {
    // Being offline is no news, so only a check the user asks for reports trouble.
    const quiet = () => { check().catch(() => {}); };
    quiet();
    const t = setInterval(quiet, 4 * 3600e3);
    const off = api.onUpdate(setPercent);
    return () => { clearInterval(t); off.then((f) => f()); };
  }, [check]);
  return { version, percent, error, check, install };
}

/**
 * Measures what is showing, animates the shell to that size, and fits the window around it.
 * The window grows before the animation and shrinks after it, so nothing is ever cut off.
 */
function useMorph(mode: string, reply: string, ready: boolean) {
  const face = useRef<HTMLDivElement>(null);
  const [size, setSize] = useState<{ width: number; height: number }>();
  const [low, setLow] = useState(false);
  const now = useRef([0, 0]);
  const timer = useRef(0);

  useLayoutEffect(() => {
    if (!ready || !face.current) return;
    const measure = () => {
      const f = face.current;
      if (!f) return;
      const { offsetWidth: width, offsetHeight: height } = f;
      setSize((s) => (s?.width === width && s.height === height ? s : { width, height }));
      // Room for the shadow: 14 at each side, 8 above and 18 below.
      const want = [width + 28, height + 26];
      const fit = ([w, h]: number[]) => {
        now.current = [w, h];
        api.fit(w, h).then(setLow);
      };
      const [w, h] = now.current;
      clearTimeout(timer.current);
      if (want[0] > w || want[1] > h) fit([Math.max(want[0], w), Math.max(want[1], h)]);
      if (want[0] < now.current[0] || want[1] < now.current[1]) timer.current = window.setTimeout(() => fit(want), MORPH + 40);
    };
    measure();
    const ro = new ResizeObserver(measure);
    ro.observe(face.current);
    return () => ro.disconnect();
  }, [mode, reply, ready]);

  return { face, size, low };
}

function History({ tasks, clear }: { tasks: Task[]; clear: () => void }) {
  const [open, setOpen] = useState<number | null>(tasks[tasks.length - 1]?.id ?? null);
  if (!tasks.length) return <p className="empty">还没有记录。你让我做的事会显示在这里。</p>;
  return (
    <div className="history">
      <div className="history-head">
        <h2>{tasks.length} 个任务</h2>
        <button className="btn quiet" onClick={clear}>清空</button>
      </div>
      {[...tasks].reverse().map((t) => (
        <article key={t.id} className={t.status}>
          <button className="row" aria-expanded={open === t.id} onClick={() => setOpen(open === t.id ? null : t.id)}>
            <span className="row-text">
              <span>{t.goal}</span>
              <small>{t.message || (t.status === "running" ? "干活中" : OUTCOME[t.status])}</small>
            </span>
            <time>{secs(t.ms)}</time>
            {t.steps.length > 0 && <Icon name="down" size={16} />}
          </button>
          {open === t.id && t.steps.length > 0 && (
            <ol>
              {t.steps.map((s, i) => (
                <li key={i} className={s.ok ? "" : "bad"}>
                  <span>{s.label}</span>
                  {s.ms > 0 && <time>{secs(s.ms)}</time>}
                </li>
              ))}
            </ol>
          )}
        </article>
      ))}
    </div>
  );
}

function ModelPicker({ snap, save, open, setOpen, onPicked }: { onPicked: () => void; open: boolean; setOpen: (v: boolean) => void; snap: Snapshot; save: (c: Config) => Promise<void> }) {
  const { config, presets, connected } = snap;
  const [provider, setProvider] = useState(config.provider);
  const [list, setList] = useState<string[] | null>(null);
  const [err, setErr] = useState("");
  const [q, setQ] = useState("");
  const box = useRef<HTMLDivElement>(null);
  const usable = presets.filter((p) => connected[p.id] && (!p.local || p.id === config.provider || config.models[p.id]));
  const name = presets.find((p) => p.id === config.provider)?.name;

  useEffect(() => {
    if (!open) return;
    let live = true;
    setList(null);
    setErr("");
    api.connect(provider, "").then((l) => live && setList(l), (e) => live && setErr(String(e)));
    return () => { live = false; };
  }, [open, provider]);

  useEffect(() => {
    if (!open) return;
    const away = (e: Event) => {
      if (e instanceof KeyboardEvent ? e.key === "Escape" : !box.current?.contains(e.target as Node)) setOpen(false);
    };
    addEventListener("pointerdown", away);
    addEventListener("keydown", away);
    return () => { removeEventListener("pointerdown", away); removeEventListener("keydown", away); };
  }, [open]);

  const words = q.toLowerCase().split(/\s+/);
  const best = snap.tested[provider];
  const shown = (list ?? []).filter((m) => words.every((w) => m.toLowerCase().includes(w))).sort((a, b) => +(b === best) - +(a === best));
  const pick = (m: string) => {
    save({ ...config, provider, models: { ...config.models, [provider]: m } });
    setOpen(false);
    setQ("");
    onPicked();
  };

  return (
    <div className="picker" ref={box}>
      <button type="button" className="chip" title={config.models[config.provider] || "选一个模型"} aria-expanded={open} onClick={() => { setProvider(config.provider); setOpen(!open); }}>
        <span className="model-name">{config.models[config.provider] || `选一个 ${name} 模型`}</span>
        <Icon name="down" size={14} />
      </button>
      {open && (
        <div className="menu">
          {usable.length > 1 && <Choice value={provider} set={setProvider} options={usable.map((p) => [p.id, p.name])} />}
          <input
            autoFocus
            aria-label="查找模型"
            value={q}
            onChange={(e) => setQ(e.target.value)}
            onKeyDown={(e) => {
              if (e.key !== "Enter") return;
              e.preventDefault(); // it sits inside the prompt's form
              if (shown[0] || q.trim()) pick(shown[0] ?? q.trim());
            }}
            placeholder="查找模型，或直接输入准确名称"
            spellCheck={false}
          />
          <div className="menu-list">
            {err ? <p className="note bad">{err}</p> : !list ? <p className="note">正在加载模型</p> : shown.length === 0 ? <p className="note">{q ? `按回车使用“${q}”` : "没找到模型"}</p> : null}
            {shown.map((m) => (
              <button type="button" key={m} className={provider === config.provider && m === config.models[provider] ? "on" : ""} onClick={() => pick(m)}>
                {m}
                {m === best && <span className="tag ok">推荐</span>}
                {provider === config.provider && m === config.models[provider] && <Icon name="check" size={15} />}
              </button>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
