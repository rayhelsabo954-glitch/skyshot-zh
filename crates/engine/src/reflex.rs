//! Commands simple enough to need no model at all. Anything ambiguous returns `None`
//! and goes to the model: a wrong instant answer is worse than a right one a second later.

use crate::action::Action;
use crate::apps;

const FILLER: &[&str] = &["hey", "hi", "ok", "okay", "please", "just", "now", "so", "can you", "could you", "would you", "skyshot", "sky shot", "嘿", "你好", "请", "麻烦", "帮我", "给我"];

#[cfg(windows)]
const KEYS: &[(&str, &str)] = &[
    ("copy", "ctrl+c"),
    ("copy that", "ctrl+c"),
    ("paste", "ctrl+v"),
    ("paste it", "ctrl+v"),
    ("undo", "ctrl+z"),
    ("undo that", "ctrl+z"),
    ("redo", "ctrl+y"),
    ("save", "ctrl+s"),
    ("save it", "ctrl+s"),
    ("select all", "ctrl+a"),
    ("new tab", "ctrl+t"),
    ("open a new tab", "ctrl+t"),
    ("open new tab", "ctrl+t"),
    ("close tab", "ctrl+w"),
    ("close this tab", "ctrl+w"),
    ("reopen tab", "ctrl+shift+t"),
    ("next tab", "ctrl+tab"),
    ("previous tab", "ctrl+shift+tab"),
    ("refresh", "f5"),
    ("reload", "f5"),
    ("go back", "alt+left"),
    ("go forward", "alt+right"),
    ("show desktop", "win+d"),
    ("minimize everything", "win+d"),
    ("press enter", "enter"),
    ("press escape", "esc"),
    ("full screen", "f11"),
    ("play", "playpause"),
    ("pause the music", "playpause"),
    ("pause the video", "playpause"),
    ("next song", "nexttrack"),
    ("previous song", "prevtrack"),
    ("mute", "mute"),
    ("unmute", "mute"),
    ("volume up", "volumeup"),
    ("volume down", "volumedown"),
    ("复制", "ctrl+c"), ("粘贴", "ctrl+v"), ("撤销", "ctrl+z"), ("重做", "ctrl+y"),
    ("保存", "ctrl+s"), ("全选", "ctrl+a"), ("新建标签页", "ctrl+t"), ("关闭标签页", "ctrl+w"),
    ("刷新", "f5"), ("后退", "alt+left"), ("前进", "alt+right"), ("显示桌面", "win+d"),
    ("按回车", "enter"), ("按退出", "esc"), ("全屏", "f11"), ("静音", "mute"),
    ("音量大一点", "volumeup"), ("音量小一点", "volumedown"), ("截图", "win+shift+s"),
];

#[cfg(target_os = "macos")]
const KEYS: &[(&str, &str)] = &[
    ("copy", "cmd+c"),
    ("copy that", "cmd+c"),
    ("paste", "cmd+v"),
    ("paste it", "cmd+v"),
    ("undo", "cmd+z"),
    ("undo that", "cmd+z"),
    ("redo", "cmd+shift+z"),
    ("save", "cmd+s"),
    ("save it", "cmd+s"),
    ("select all", "cmd+a"),
    ("new tab", "cmd+t"),
    ("open a new tab", "cmd+t"),
    ("open new tab", "cmd+t"),
    ("close tab", "cmd+w"),
    ("close this tab", "cmd+w"),
    ("reopen tab", "cmd+shift+t"),
    ("next tab", "ctrl+tab"),
    ("previous tab", "ctrl+shift+tab"),
    ("refresh", "cmd+r"),
    ("reload", "cmd+r"),
    ("go back", "cmd+["),
    ("go forward", "cmd+]"),
    ("press enter", "enter"),
    ("press escape", "esc"),
    ("full screen", "ctrl+cmd+f"),
    ("mute", "mute"),
    ("unmute", "mute"),
    ("volume up", "volumeup"),
    ("volume down", "volumedown"),
    ("复制", "cmd+c"), ("粘贴", "cmd+v"), ("撤销", "cmd+z"), ("重做", "cmd+y"),
    ("保存", "cmd+s"), ("全选", "cmd+a"), ("新建标签页", "cmd+t"), ("关闭标签页", "cmd+w"),
    ("刷新", "cmd+r"), ("后退", "cmd+["), ("前进", "cmd+]"), ("显示桌面", "win+d"),
    ("按回车", "enter"), ("按退出", "esc"), ("全屏", "f11"), ("静音", "mute"),
    ("音量大一点", "volumeup"), ("音量小一点", "volumedown"), ("截图", "cmd+shift+4"),
];

#[cfg(target_os = "linux")]
const KEYS: &[(&str, &str)] = &[
    ("copy", "ctrl+c"),
    ("copy that", "ctrl+c"),
    ("paste", "ctrl+v"),
    ("paste it", "ctrl+v"),
    ("undo", "ctrl+z"),
    ("undo that", "ctrl+z"),
    ("redo", "ctrl+y"),
    ("save", "ctrl+s"),
    ("save it", "ctrl+s"),
    ("select all", "ctrl+a"),
    ("new tab", "ctrl+t"),
    ("open a new tab", "ctrl+t"),
    ("open new tab", "ctrl+t"),
    ("close tab", "ctrl+w"),
    ("close this tab", "ctrl+w"),
    ("reopen tab", "ctrl+shift+t"),
    ("next tab", "ctrl+tab"),
    ("previous tab", "ctrl+shift+tab"),
    ("refresh", "f5"),
    ("reload", "f5"),
    ("go back", "alt+left"),
    ("go forward", "alt+right"),
    ("show desktop", "win+d"),
    ("minimize everything", "win+d"),
    ("press enter", "enter"),
    ("press escape", "esc"),
    ("full screen", "f11"),
    ("play", "playpause"),
    ("pause the music", "playpause"),
    ("pause the video", "playpause"),
    ("next song", "nexttrack"),
    ("previous song", "prevtrack"),
    ("mute", "mute"),
    ("unmute", "mute"),
    ("volume up", "volumeup"),
    ("volume down", "volumedown"),
    ("复制", "ctrl+c"), ("粘贴", "ctrl+v"), ("撤销", "ctrl+z"), ("重做", "ctrl+y"),
    ("保存", "ctrl+s"), ("全选", "ctrl+a"), ("新建标签页", "ctrl+t"), ("关闭标签页", "ctrl+w"),
    ("刷新", "f5"), ("后退", "alt+left"), ("前进", "alt+right"), ("显示桌面", "win+d"),
    ("按回车", "enter"), ("按退出", "esc"), ("全屏", "f11"), ("静音", "mute"),
    ("音量大一点", "volumeup"), ("音量小一点", "volumedown"), ("截图", "printscreen"),
];

#[derive(Debug, Clone, Copy, PartialEq, Eq)]
pub enum Intent {
    Stop,
    Pause,
    Resume,
    Yes,
    No,
}

fn tidy(text: &str) -> &str {
    let mut t = text.trim().trim_end_matches(['.', '!', '?', ',', '。', '！', '？', '，']).trim();
    'outer: loop {
        for f in FILLER {
            if t.len() > f.len() && t.is_char_boundary(f.len()) && t[..f.len()].eq_ignore_ascii_case(f) {
                let rest = &t[f.len()..];
                // Chinese needs no space after a filler word.
                if rest.starts_with([' ', ',', '，']) || !f.is_ascii() {
                    t = rest.trim_start_matches([' ', ',', '，']);
                    continue 'outer;
                }
            }
        }
        return t;
    }
}

/// What a remark means while a run is in progress. `None` means it's a new instruction.
pub fn intent(text: &str) -> Option<Intent> {
    let t = tidy(text).to_lowercase().replace(',', "");
    let t = t.strip_suffix(" please").unwrap_or(&t);
    Some(match t {
        "stop" | "stop it" | "stop that" | "stop stop" | "cancel" | "cancel that" | "abort" | "halt" | "quit"
        | "enough" | "never mind" | "nevermind" | "forget it" | "ruko" | "ruk jao" | "bas" | "band karo"
        | "停" | "停下" | "停止" | "不要了" | "算了" | "取消" | "别做了" => Intent::Stop,
        "pause" | "wait" | "hold on" | "one second" | "hang on" | "wait a second" | "暂停" | "等一下" | "等一等" | "先等一下" => Intent::Pause,
        "continue" | "resume" | "go on" | "carry on" | "keep going" | "继续" | "接着" | "接着做" => Intent::Resume,
        "yes" | "yeah" | "yep" | "sure" | "allow" | "go ahead" | "do it" | "approve" | "haan" | "ha" | "好" | "好的" | "可以" | "允许" | "同意" | "行" | "嗯" => Intent::Yes,
        "no" | "nope" | "don't" | "do not" | "deny" | "nahi" | "不" | "不要" | "不行" | "不允许" | "别" => Intent::No,
        _ => return None,
    })
}

pub fn plan(text: &str) -> Option<Vec<Action>> {
    let t = tidy(text);
    if t.is_empty() || t.len() > 160 {
        return None;
    }
    if let Some(a) = single(t) {
        return Some(vec![a]);
    }
    // "open notepad and type hello": instant only if every part is.
    for sep in [" and then ", ", then ", " then ", " and ", "，然后", "然后", "，再", "接着"] {
        if let Some(i) = find_ci(t, sep) {
            let first = single(t[..i].trim())?;
            let mut rest = plan(&t[i + sep.len()..])?;
            // Later steps would race a page that is still loading.
            if matches!(first, Action::Url { .. }) {
                return None;
            }
            rest.insert(0, first);
            return Some(rest);
        }
    }
    None
}

fn find_ci(hay: &str, needle: &str) -> Option<usize> {
    let lower = hay.to_ascii_lowercase();
    lower.find(needle)
}

fn after<'a>(t: &'a str, prefixes: &[&str]) -> Option<&'a str> {
    prefixes
        .iter()
        .find(|p| t.len() > p.len() && t.is_char_boundary(p.len()) && t[..p.len()].eq_ignore_ascii_case(p))
        .map(|p| t[p.len()..].trim())
}

fn compound(s: &str) -> bool {
    let l = format!(" {} ", s.to_lowercase());
    [" and ", " then ", " with ", " from ", " in ", " on ", " that ", " which ", " to ", ",", "然后", "并且", "里的", "上面的"].iter().any(|w| l.contains(w))
}

fn single(t: &str) -> Option<Action> {
    let low = t.to_lowercase();
    if let Some((_, k)) = KEYS.iter().find(|(n, _)| *n == low) {
        return Some(Action::Key { k: k.to_string() });
    }
    if low == "scroll down" || low == "scroll up" {
        return Some(Action::Scroll { dir: Some(low[7..].into()), n: Some(5), e: None, x: None, y: None });
    }
    if low == "向下滚动" || low == "往下滚" || low == "向上滚动" || low == "往上滚" {
        let dir = if low.contains('下') { "down" } else { "up" };
        return Some(Action::Scroll { dir: Some(dir.into()), n: Some(5), e: None, x: None, y: None });
    }
    if let Some(what) = after(t, &["go to ", "visit ", "navigate to ", "open website ", "open the website ", "打开网站", "去"]) {
        return apps::site(what).map(|u| Action::Url { u });
    }
    if let Some(q) = after(t, &["search for ", "google ", "search the web for ", "look up ", "搜索", "搜一下", "查一下"]) {
        return (!compound(q)).then(|| Action::Url { u: apps::search_url(q) });
    }
    if let Some(name) = after(t, &["open up ", "open the ", "open ", "launch ", "start ", "打开", "启动", "开启"]) {
        if compound(name) || name.split(' ').count() > 4 || name.chars().count() > 20 {
            return None;
        }
        if apps::resolve(name).is_some() {
            return Some(Action::Open { app: name.into() });
        }
        return apps::site(name).map(|u| Action::Url { u });
    }
    if let Some(text) = after(t, &["type ", "write ", "输入", "打字"]) {
        // Quoted text is literal. Otherwise "write a poem" is a job for the model.
        let quoted = text.len() > 2 && text.starts_with(['"', '“']) && text.ends_with(['"', '”']);
        if quoted {
            return Some(Action::Type { t: text.trim_matches(['"', '“', '”']).into(), name: None, e: None, clear: false, enter: false });
        }
    }
    None
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn simple_things_are_instant() {
        assert_eq!(plan("Hey SkyShot, please open Downloads."), Some(vec![Action::Open { app: "Downloads".into() }]));
        assert_eq!(plan("go to youtube"), Some(vec![Action::Url { u: "https://www.youtube.com".into() }]));
        assert_eq!(plan("Undo that!"), Some(vec![Action::Key { k: if cfg!(target_os = "macos") { "cmd+z" } else { "ctrl+z" }.into() }]));
        assert_eq!(plan("open downloads and type \"Hello There\"").unwrap().len(), 2);
    }

    #[test]
    fn anything_needing_judgment_goes_to_the_model() {
        for t in [
            "open the email from John and reply to him",
            "write a poem about rain",
            "type an apology to my boss",
            "delete all my files in Downloads",
            "go to youtube and play lofi",
            "search for flights to Delhi and pick the cheapest",
            "save the report as a PDF",
            "open the third result",
        ] {
            assert_eq!(plan(t), None, "{t}");
        }
    }

    #[test]
    fn chinese_commands() {
        assert_eq!(intent("停下"), Some(Intent::Stop));
        assert_eq!(intent("不要"), Some(Intent::No));
        assert_eq!(intent("好的"), Some(Intent::Yes));
        assert_eq!(intent("等一下"), Some(Intent::Pause));
        assert_eq!(plan("复制"), Some(vec![Action::Key { k: if cfg!(target_os = "macos") { "cmd+c" } else { "ctrl+c" }.into() }]));
        #[cfg(windows)]
        assert_eq!(plan("打开记事本"), Some(vec![Action::Open { app: "记事本".into() }]));
    }

    #[test]
    fn interruptions() {
        assert_eq!(intent("Stop!"), Some(Intent::Stop));
        assert_eq!(intent("okay, wait."), Some(Intent::Pause));
        assert_eq!(intent("Yes, please"), Some(Intent::Yes));
        assert_eq!(intent("no, use the blue one instead"), None);
        assert_eq!(intent("stop at the second page"), None);
    }
}
