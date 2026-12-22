//! Small HTML writing helpers. Text and attribute escaping match what the pages have always
//! shipped: text escapes `& < > " '`, attribute values escape `&` and `"`.

pub fn text(value: &str) -> String {
    let mut out = String::with_capacity(value.len());
    for c in value.chars() {
        match c {
            '&' => out.push_str("&amp;"),
            '<' => out.push_str("&lt;"),
            '>' => out.push_str("&gt;"),
            '"' => out.push_str("&quot;"),
            '\'' => out.push_str("&#39;"),
            _ => out.push(c),
        }
    }
    out
}

pub fn attr_value(value: &str) -> String {
    value.replace('&', "&amp;").replace('"', "&quot;")
}

/// ` name="value"`, or ` name` when the value is empty.
pub fn attr(name: &str, value: &str) -> String {
    if value.is_empty() { format!(" {name}") } else { format!(" {name}=\"{}\"", attr_value(value)) }
}

/// Renders a list of attributes in order.
pub fn attrs(list: &[(&str, &str)]) -> String {
    list.iter().map(|(name, value)| attr(name, value)).collect()
}

/// A JSON string literal.
pub fn json_string(value: &str) -> String {
    let mut out = String::with_capacity(value.len() + 2);
    out.push('"');
    for c in value.chars() {
        match c {
            '"' => out.push_str("\\\""),
            '\\' => out.push_str("\\\\"),
            '\n' => out.push_str("\\n"),
            '\r' => out.push_str("\\r"),
            '\t' => out.push_str("\\t"),
            c if (c as u32) < 0x20 => out.push_str(&format!("\\u{:04x}", c as u32)),
            c => out.push(c),
        }
    }
    out.push('"');
    out
}

pub const ICONS: [(&str, &str); 22] = [
    ("museum", "M2 7L10 2L18 7H2M4 10V15M8 10V15M12 10V15M16 10V15M2 18H18"),
    ("north-east", "M4 16L16 4M5 4H16V15"),
    ("down", "M10 2V18M3 11L10 18L17 11"),
    ("pin", "M10 18S3.8 11.6 3.8 7.5a6.2 6.2 0 1 1 12.4 0C16.2 11.6 10 18 10 18ZM12 7.5a2 2 0 1 1-4 0a2 2 0 1 1 4 0"),
    ("mail", "M2 4h16v12H2z M2 4l8 7 8-7"),
    ("phone", "M4 2h4l1 5-3 2a11 11 0 0 0 5 5l2-3 5 1v4a2 2 0 0 1-2 2C8.3 18 2 11.7 2 4a2 2 0 0 1 2-2z"),
    ("download", "M10 2v10 M6 8l4 4 4-4 M3 13v4h14v-4"),
    ("card", "M2 4h16v12H2z M5 12h4 M7 8a1 1 0 1 0 0 2 1 1 0 0 0 0-2z M12 8h3 M12 12h3"),
    ("external", "M10 3h7v7 M17 3l-8 8 M7 3H3v14h14v-4"),
    ("copy", "M6 6h11v11H6z M3 14V3h11"),
    ("check", "M4 10l4 4 8-8"),
    ("cross", "M5 5l10 10 M15 5 5 15"),
    ("slash-circle", "M10 3a7 7 0 1 0 0 14 7 7 0 0 0 0-14z M5 15 15 5"),
    ("question", "M6 7a4 4 0 0 1 8 0c0 2-4 3-4 5 M10 16h.01"),
    ("menu", "M3 5h14 M3 10h14 M3 15h14"),
    ("close", "M4 4l12 12 M16 4 4 16"),
    ("reset", "M3 3v5h5 M3 8a7 7 0 1 1 1 7"),
    ("play", "M6 3l10 7-10 7z"),
    ("step", "M3 4l9 6-9 6z M16 4v12"),
    ("pause", "M7 4v12 M13 4v12"),
    ("plus", "M4 10h12 M10 4v12"),
    ("minus", "M4 10h12"),
];

pub fn icon_path(name: &str) -> &'static str {
    ICONS.iter().find(|(key, _)| *key == name).map(|(_, path)| *path).expect("known icon")
}

/// The 20 px stroked icon. `class` adds classes after `icon`.
pub fn icon(name: &str, class: &str) -> String {
    let classes = if class.is_empty() { "icon".to_string() } else { format!("icon {class}") };
    format!(
        "<svg class=\"{classes}\" width=\"20\" height=\"20\" viewBox=\"0 0 20 20\" fill=\"none\" stroke=\"currentColor\" stroke-width=\"2\" stroke-linecap=\"square\" stroke-linejoin=\"miter\" aria-hidden=\"true\" focusable=\"false\"><path d=\"{}\"></path></svg>",
        icon_path(name)
    )
}

/// A status lamp. `small` selects the 10 px lamp.
pub fn lamp(state: &str, small: bool) -> String {
    let class = if small { "lamp lamp--small" } else { "lamp" };
    format!(
        "<span class=\"{class}\" data-state=\"{state}\" aria-hidden=\"true\"><span class=\"lamp__fill\"></span>{}{}{}</span>",
        icon("check", "lamp__mark lamp__check"),
        icon("pause", "lamp__mark lamp__pause"),
        icon("cross", "lamp__mark lamp__cross"),
    )
}

pub struct Button<'a> {
    pub variant: &'a str,
    pub class: &'a str,
    pub href: Option<&'a str>,
    pub icon: Option<&'a str>,
    /// Extra attributes in order. Boolean attributes carry the value `true`.
    pub attrs: &'a [(&'a str, &'a str)],
}

impl Default for Button<'_> {
    fn default() -> Self {
        Button { variant: "secondary", class: "", href: None, icon: None, attrs: &[] }
    }
}

/// The shared button: an `a` with `href`, otherwise a `button type="button"`.
pub fn button(spec: Button, inner: &str) -> String {
    let mut classes = format!("button button--{}", spec.variant);
    if !spec.class.is_empty() {
        classes.push(' ');
        classes.push_str(spec.class);
    }
    let icon_markup = spec.icon.map(|name| icon(name, "")).unwrap_or_default();
    match spec.href {
        Some(href) => {
            format!("<a{}{}{}>{icon_markup}{inner}</a>", attr("href", href), attrs(spec.attrs), attr("class", &classes))
        }
        None => format!(
            "<button type=\"button\"{}{}>{icon_markup}{inner}</button>",
            attrs(spec.attrs),
            attr("class", &classes)
        ),
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn escapes_text_and_attributes() {
        assert_eq!(text("Domino's <b> & \"x\""), "Domino&#39;s &lt;b&gt; &amp; &quot;x&quot;");
        assert_eq!(attr("data-caption", "Domino's \"x\" & y"), " data-caption=\"Domino's &quot;x&quot; &amp; y\"");
        assert_eq!(attr("data-uses", ""), " data-uses");
    }

    #[test]
    fn json_strings_escape_quotes_and_controls() {
        assert_eq!(json_string("a\"b\\c\n"), "\"a\\\"b\\\\c\\n\"");
    }
}
