//! A small HTML parser for the checks. It handles the markup this project writes (and ordinary
//! hand-written HTML): elements, void elements, attributes, text, comments, raw-text `script`
//! and `style`, and character references.

pub struct Node {
    /// Empty for text nodes.
    pub tag: String,
    pub attrs: Vec<(String, String)>,
    pub text: String,
    pub parent: Option<usize>,
    pub children: Vec<usize>,
    /// Byte offsets of the whole element (start tag to end tag) in the source.
    pub start: usize,
    pub end: usize,
}

impl Node {
    pub fn attr(&self, name: &str) -> Option<&str> {
        self.attrs.iter().find(|(key, _)| key == name).map(|(_, value)| value.as_str())
    }

    pub fn is_text(&self) -> bool {
        self.tag.is_empty()
    }
}

pub struct Document {
    pub nodes: Vec<Node>,
}

const VOID: [&str; 14] =
    ["area", "base", "br", "col", "embed", "hr", "img", "input", "link", "meta", "source", "track", "wbr", "!doctype"];
const BLOCK: [&str; 31] = [
    "article",
    "aside",
    "body",
    "br",
    "dd",
    "div",
    "dl",
    "dt",
    "figcaption",
    "figure",
    "footer",
    "h1",
    "h2",
    "h3",
    "h4",
    "h5",
    "h6",
    "header",
    "hr",
    "li",
    "main",
    "nav",
    "ol",
    "p",
    "section",
    "table",
    "td",
    "th",
    "tr",
    "ul",
    "summary",
];

pub fn decode_entities(text: &str) -> String {
    if !text.contains('&') {
        return text.to_string();
    }
    let mut out = String::with_capacity(text.len());
    let mut rest = text;
    while let Some(index) = rest.find('&') {
        out.push_str(&rest[..index]);
        rest = &rest[index..];
        let end = rest.find(';').filter(|end| *end <= 10);
        let decoded = end.and_then(|end| {
            let name = &rest[1..end];
            let value = match name {
                "amp" => Some('&'),
                "lt" => Some('<'),
                "gt" => Some('>'),
                "quot" => Some('"'),
                "apos" => Some('\''),
                "nbsp" => Some('\u{a0}'),
                _ if name.starts_with("#x") || name.starts_with("#X") => {
                    u32::from_str_radix(&name[2..], 16).ok().and_then(char::from_u32)
                }
                _ if name.starts_with('#') => name[1..].parse().ok().and_then(char::from_u32),
                _ => None,
            };
            value.map(|value| (value, end))
        });
        match decoded {
            Some((value, end)) => {
                out.push(value);
                rest = &rest[end + 1..];
            }
            None => {
                out.push('&');
                rest = &rest[1..];
            }
        }
    }
    out.push_str(rest);
    out
}

impl Document {
    pub fn parse(source: &str) -> Document {
        let mut nodes = vec![Node {
            tag: "#document".into(),
            attrs: Vec::new(),
            text: String::new(),
            parent: None,
            children: Vec::new(),
            start: 0,
            end: source.len(),
        }];
        let mut stack = vec![0usize];
        let bytes = source.as_bytes();
        let mut i = 0;
        let push_text = |nodes: &mut Vec<Node>, stack: &[usize], from: usize, to: usize| {
            if to > from {
                let parent = *stack.last().unwrap();
                let id = nodes.len();
                nodes.push(Node {
                    tag: String::new(),
                    attrs: Vec::new(),
                    text: decode_entities(&source[from..to]),
                    parent: Some(parent),
                    children: Vec::new(),
                    start: from,
                    end: to,
                });
                nodes[parent].children.push(id);
            }
        };
        let mut text_start = 0;
        while i < bytes.len() {
            if bytes[i] != b'<' {
                i += 1;
                continue;
            }
            if source[i..].starts_with("<!--") {
                push_text(&mut nodes, &stack, text_start, i);
                let end = source[i..].find("-->").map(|e| i + e + 3).unwrap_or(bytes.len());
                i = end;
                text_start = i;
                continue;
            }
            let next = bytes.get(i + 1).copied().unwrap_or(b' ');
            if next == b'/' {
                // End tag.
                let close = source[i..].find('>').map(|e| i + e).unwrap_or(bytes.len());
                let name = source[i + 2..close].trim().to_ascii_lowercase();
                push_text(&mut nodes, &stack, text_start, i);
                if let Some(position) = stack.iter().rposition(|&id| nodes[id].tag == name) {
                    for &id in &stack[position..] {
                        nodes[id].end = close + 1;
                    }
                    stack.truncate(position);
                }
                i = close + 1;
                text_start = i;
                continue;
            }
            if !(next.is_ascii_alphabetic() || next == b'!') {
                i += 1;
                continue;
            }
            push_text(&mut nodes, &stack, text_start, i);
            // Start tag: name, then attributes until `>`.
            let mut j = i + 1;
            while j < bytes.len() && !bytes[j].is_ascii_whitespace() && bytes[j] != b'>' && bytes[j] != b'/' {
                j += 1;
            }
            let tag = source[i + 1..j].to_ascii_lowercase();
            let mut attrs = Vec::new();
            let mut self_closing = false;
            loop {
                while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                    j += 1;
                }
                if j >= bytes.len() {
                    break;
                }
                if bytes[j] == b'>' {
                    j += 1;
                    break;
                }
                if bytes[j] == b'/' {
                    self_closing = true;
                    j += 1;
                    continue;
                }
                let name_start = j;
                while j < bytes.len() && !bytes[j].is_ascii_whitespace() && !b"=>/".contains(&bytes[j]) {
                    j += 1;
                }
                let name = source[name_start..j].to_ascii_lowercase();
                let mut value = String::new();
                while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                    j += 1;
                }
                if j < bytes.len() && bytes[j] == b'=' {
                    j += 1;
                    while j < bytes.len() && bytes[j].is_ascii_whitespace() {
                        j += 1;
                    }
                    if j < bytes.len() && (bytes[j] == b'"' || bytes[j] == b'\'') {
                        let quote = bytes[j];
                        let value_start = j + 1;
                        j = value_start;
                        while j < bytes.len() && bytes[j] != quote {
                            j += 1;
                        }
                        value = decode_entities(&source[value_start..j]);
                        j += 1;
                    } else {
                        let value_start = j;
                        while j < bytes.len() && !bytes[j].is_ascii_whitespace() && bytes[j] != b'>' {
                            j += 1;
                        }
                        value = decode_entities(&source[value_start..j]);
                    }
                }
                attrs.push((name, value));
            }
            let parent = *stack.last().unwrap();
            let id = nodes.len();
            nodes.push(Node {
                tag: tag.clone(),
                attrs,
                text: String::new(),
                parent: Some(parent),
                children: Vec::new(),
                start: i,
                end: j,
            });
            nodes[parent].children.push(id);
            i = j;
            text_start = i;
            if tag == "script" || tag == "style" {
                let close = format!("</{tag}");
                let end = source[i..].to_ascii_lowercase().find(&close).map(|e| i + e).unwrap_or(bytes.len());
                nodes[id].text = source[i..end].to_string();
                let tag_end = source[end..].find('>').map(|e| end + e + 1).unwrap_or(bytes.len());
                nodes[id].end = tag_end;
                i = tag_end;
                text_start = i;
            } else if !(self_closing || VOID.contains(&tag.as_str())) {
                stack.push(id);
            }
        }
        push_text(&mut nodes, &stack, text_start, bytes.len());
        Document { nodes }
    }

    pub fn elements(&self) -> impl Iterator<Item = (usize, &Node)> {
        self.nodes.iter().enumerate().filter(|(_, node)| !node.is_text() && node.tag != "#document")
    }

    pub fn by_id(&self, id: &str) -> Option<usize> {
        self.elements().find(|(_, node)| node.attr("id") == Some(id)).map(|(index, _)| index)
    }

    pub fn ancestors(&self, index: usize) -> impl Iterator<Item = usize> + '_ {
        std::iter::successors(self.nodes[index].parent, move |&id| self.nodes[id].parent)
    }

    /// Visible text, with spaces around block elements, skipping `script`, `style` and any node
    /// for which `skip` returns true. `noscript` content is markup when scripting is off.
    pub fn text(&self, index: usize, skip: &dyn Fn(&Document, usize) -> bool) -> String {
        let node = &self.nodes[index];
        if skip(self, index) {
            return String::new();
        }
        if node.is_text() {
            return node.text.clone();
        }
        if node.tag == "script" || node.tag == "style" {
            return String::new();
        }
        let inner: String = node.children.iter().map(|&child| self.text(child, skip)).collect();
        if BLOCK.contains(&node.tag.as_str()) { format!(" {inner} ") } else { inner }
    }

    pub fn all_text(&self) -> String {
        self.text(0, &|_, _| false)
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn parses_elements_text_and_offsets() {
        let source = "<!DOCTYPE html><p class=\"a\" hidden>Domino&#39;s <b>x</b></p><script>if (a < b) {}</script><hr><div id=\"d\">y</div>";
        let doc = Document::parse(source);
        let p = doc.elements().find(|(_, n)| n.tag == "p").unwrap().1;
        assert_eq!(p.attr("class"), Some("a"));
        assert_eq!(p.attr("hidden"), Some(""));
        assert_eq!(&source[p.start..p.end], "<p class=\"a\" hidden>Domino&#39;s <b>x</b></p>");
        assert_eq!(doc.all_text().split_whitespace().collect::<Vec<_>>(), ["Domino's", "x", "y"]);
        let div = doc.by_id("d").unwrap();
        assert_eq!(doc.nodes[div].parent, Some(0));
    }
}
