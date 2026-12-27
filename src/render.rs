//! Page templates. Each function returns finished HTML from `content.rs`.

use crate::content::{self as c, Block, Model, Part, Project};
use crate::html::{Button, attr, attrs, button, icon, json_string, lamp, text};

/// Hashed asset URLs a page links to.
pub struct Assets {
    pub display_font: String,
    pub body_font: String,
    /// Stylesheet bundles by name: `base`, `figure`, `home`, `sections`, `case-study`.
    pub styles: Vec<(String, String)>,
    pub boot_script: String,
}

impl Assets {
    pub(crate) fn style(&self, name: &str) -> &str {
        &self.styles.iter().find(|(key, _)| key == name).expect("known stylesheet bundle").1
    }
}

pub enum Page<'a> {
    Home,
    NotFound,
    CaseStudy(&'a Project),
}

pub struct PageMeta {
    pub title: String,
    pub description: String,
    pub canonical: String,
    pub og_type: &'static str,
    pub noindex: bool,
}

pub fn page_meta(page: &Page) -> PageMeta {
    match page {
        Page::Home => PageMeta {
            title: c::HOME_TITLE.into(),
            description: c::HOME_DESCRIPTION.into(),
            canonical: format!("{}/", c::SITE_ORIGIN),
            og_type: "profile",
            noindex: false,
        },
        Page::NotFound => PageMeta {
            title: c::NOT_FOUND_PAGE_TITLE.into(),
            description: c::NOT_FOUND_LEAD.into(),
            canonical: format!("{}/404.html", c::SITE_ORIGIN),
            og_type: "article",
            noindex: true,
        },
        Page::CaseStudy(project) => PageMeta {
            title: project.page_title.into(),
            description: project.description.into(),
            canonical: format!("{}{}", c::SITE_ORIGIN, project.href),
            og_type: "article",
            noindex: false,
        },
    }
}

/// The stylesheet bundles each page links, in cascade order.
fn page_styles(page: &Page) -> &'static [&'static str] {
    match page {
        Page::Home => &["base", "figure", "sections", "home"],
        Page::NotFound => &["base", "sections"],
        Page::CaseStudy(_) => &["base", "figure", "case-study"],
    }
}

/// Build-time values a page depends on.
pub struct Options<'a> {
    /// The month open-ended timeline rows run to (YYYY-MM).
    pub build_month: &'a str,
    /// `content::LINKEDIN_URL`, or empty to leave LinkedIn out.
    pub linkedin_url: &'a str,
}

pub fn render_page(page: &Page, assets: &Assets, options: &Options) -> String {
    let meta = page_meta(page);
    let mut out = String::with_capacity(128 * 1024);
    out.push_str("<!DOCTYPE html><html");
    out.push_str(&attr("lang", c::SITE.language));
    out.push_str(
        "><head><meta charset=\"utf-8\"><meta name=\"viewport\" content=\"width=device-width, initial-scale=1\">",
    );
    out.push_str(&format!("<meta name=\"theme-color\"{}>", attr("content", c::THEME_COLOR)));
    out.push_str(&format!("<title>{}</title>", text(&meta.title)));
    out.push_str(&format!("<meta name=\"description\"{}>", attr("content", &meta.description)));
    if meta.noindex {
        out.push_str("<meta name=\"robots\" content=\"noindex\">");
    }
    out.push_str(&format!("<link rel=\"canonical\"{}>", attr("href", &meta.canonical)));
    out.push_str(&format!("<link rel=\"icon\"{} type=\"image/svg+xml\">", attr("href", c::FAVICON)));
    out.push_str(&format!("<link rel=\"apple-touch-icon\"{}>", attr("href", c::TOUCH_ICON)));
    let og = [
        ("og:type", meta.og_type.to_string()),
        ("og:title", meta.title.clone()),
        ("og:description", meta.description.clone()),
        ("og:url", meta.canonical.clone()),
        ("og:site_name", c::SITE.name.to_string()),
        ("og:image", format!("{}/og.png", c::SITE_ORIGIN)),
        ("og:image:width", c::SHARE_IMAGE_WIDTH.to_string()),
        ("og:image:height", c::SHARE_IMAGE_HEIGHT.to_string()),
        ("og:image:alt", c::SHARE_IMAGE_ALT.to_string()),
    ];
    for (property, content) in og {
        out.push_str(&format!("<meta property=\"{property}\"{}>", attr("content", &content)));
    }
    out.push_str(&format!("<meta name=\"twitter:card\"{}>", attr("content", c::TWITTER_CARD)));
    if matches!(page, Page::Home) {
        out.push_str("<script type=\"application/ld+json\">");
        out.push_str(&person_json_ld(options.linkedin_url).replace('<', "\\u003c"));
        out.push_str("</script>");
    }
    for font in [&assets.display_font, &assets.body_font] {
        out.push_str(&format!(
            "<link rel=\"preload\"{} as=\"font\" type=\"font/woff2\" crossorigin>",
            attr("href", font)
        ));
    }
    for name in page_styles(page) {
        out.push_str(&format!("<link rel=\"stylesheet\"{}>", attr("href", assets.style(name))));
    }
    out.push_str("<noscript><link rel=\"stylesheet\" href=\"/noscript.css\"></noscript>");
    out.push_str("</head><body>");
    out.push_str(&button(
        Button { variant: "primary", class: "skip-link", href: Some(c::NAV_SKIP_HREF), ..Default::default() },
        &text(c::NAV_SKIP),
    ));
    out.push_str(&nav());
    out.push_str("<main class=\"main\" id=\"main\" tabindex=\"-1\">");

    match page {
        Page::Home => out.push_str(&home(options)),
        Page::NotFound => out.push_str(&not_found()),
        Page::CaseStudy(project) => out.push_str(&case_study(project)),
    }
    out.push_str("</main>");
    out.push_str(&footer());
    out.push_str(&format!("<script type=\"module\"{}></script></body></html>", attr("src", &assets.boot_script)));
    out
}

fn nav_links() -> String {
    c::NAV_LINKS
        .iter()
        .map(|link| {
            format!(
                r#"<a class="site-nav__link" href="/#{id}" data-section-link="{id}">{}{}</a>"#,
                text(link.text),
                if link.id == "contact" { icon("north-east", "") } else { String::new() },
                id = link.id
            )
        })
        .collect()
}

fn resume_button(variant: &str, label: &str) -> String {
    button(
        Button {
            variant,
            href: Some(c::RESUME.href),
            icon: Some("download"),
            attrs: &[("download", c::RESUME.filename)],
            ..Default::default()
        },
        &text(label),
    )
}

fn nav() -> String {
    let menu = button(
        Button {
            class: "site-nav__menu",
            attrs: &[
                ("aria-controls", "nav-sheet"),
                ("aria-expanded", "false"),
                ("data-js-only", "true"),
                ("data-menu-toggle", "true"),
                ("data-open-label", c::NAV_MENU),
                ("data-close-label", c::NAV_CLOSE),
            ],
            ..Default::default()
        },
        &format!(
            "{}{}<span data-menu-label>{}</span>",
            icon("menu", "site-nav__menu-icon"),
            icon("close", "site-nav__close-icon"),
            text(c::NAV_MENU)
        ),
    );
    format!(
        r##"<header class="site-header"><nav class="site-nav"{label}>
          <div class="site-nav__bar container">
            <a class="site-nav__brand"{brand} aria-label="{name}">{mark}</a>
            <button type="button" class="motion-switch" aria-label="Pause motion" title="Pause motion" hidden>
                  <svg width="20" height="20" viewBox="0 0 20 20" aria-hidden="true" fill="currentColor">
                    <path d="M5 4h3v12H5zM12 4h3v12h-3z"/><path d="M5 3l12 7-12 7z"/>
                  </svg>
                </button>
            <a class="quick-contact" href="/#contact">Contact{out}</a>
            {menu}
          </div><noscript><div class="site-nav__links container">{links}</div></noscript>
          <div class="site-nav__sheet" id="nav-sheet" hidden><div class="site-nav__links container">{links}</div><div class="menu-base container"><a href="/#education">Education</a><a href="/#process">How it works</a>{sheet_resume}</div></div>
        </nav></header>"##,
        label = attr("aria-label", c::NAV_LABEL),
        brand = attr("href", c::NAV_NAME_HREF),
        name = text(c::SITE.name),
        mark = include_str!("../web/art/mark.svg"),
        out = icon("north-east", ""),
        links = nav_links(),
        sheet_resume = resume_button("primary", c::RESUME.label),
    )
}

fn footer() -> String {
    format!(
        "<footer class=\"site-footer\"><div class=\"site-footer__row container small\"><p>{}, {}</p><p><a{}>{}</a></p><p>{}</p></div></footer>",
        text(c::SITE.name),
        c::SITE.year,
        attr("href", c::FOOTER_SITE_FLOW.href),
        text(c::FOOTER_SITE_FLOW.text),
        text(c::FOOTER_PRIVACY)
    )
}

// Static SVG traces keep the spatial cues available when scripting is off.
fn artwork(name: &str, trace: &str) -> String {
    format!(
        r##"<div class="kinetic" data-art="{name}" aria-hidden="true"><svg viewBox="0 0 300 160" fill="none" stroke="currentColor"><path d="{trace}"/></svg></div>"##
    )
}

fn not_found() -> String {
    format!(
        r#"<div class="not-found container">
          <div class="missing"><span aria-hidden="true">4</span>{}<span aria-hidden="true">4</span></div>
          <h1>{}</h1><p class="lead">{}</p>
          <div class="not-found__actions">{}<a{}>{}</a></div></div>"#,
        artwork("missing", "M210 80A60 60 0 1 1 90 80A60 60 0 1 1 210 80L90 80"),
        text(c::NOT_FOUND_TITLE),
        text(c::NOT_FOUND_LEAD),
        button(
            Button { variant: "primary", href: Some(c::NOT_FOUND_BACK.href), ..Default::default() },
            &text(c::NOT_FOUND_BACK.text)
        ),
        attr("href", c::SITE.email_href),
        text(c::HERO_EMAIL)
    )
}

// ---------------------------------------------------------------------------------------------
// Home

pub fn print_contact_line() -> String {
    let host = c::SITE_ORIGIN.trim_start_matches("https://");
    let github = c::GITHUB.href.trim_start_matches("https://");
    format!("{}, {}, {host}, {github}", c::SITE.location, c::SITE.email)
}

fn home(options: &Options) -> String {
    let mut out = String::new();
    out.push_str(&hero(options));

    out.push_str(&work());
    out.push_str(&projects());
    out.push_str(&builds());
    out.push_str(&experience(options.build_month));
    out.push_str(&education());
    out.push_str(&site_flow());
    out.push_str(&contact(options.linkedin_url));
    out
}

fn hero(options: &Options) -> String {
    let profile = |label: &str, href: &str| {
        format!(r#"<a{} rel="me noopener">{}{}</a>"#, attr("href", href), text(label), icon("north-east", ""))
    };
    let mut profiles = profile(c::GITHUB.text, c::GITHUB.href);
    if !options.linkedin_url.is_empty() {
        profiles.push_str(&profile(c::LINKEDIN_TEXT, options.linkedin_url));
    }
    format!(
        r##"<section class="hero" id="top" aria-labelledby="site-heading">
          <canvas hidden aria-hidden="true"></canvas>
          <div class="hero__identity container">
            <div class="hero__copy">
              <h1 id="site-heading">{name}</h1>
              <p class="profession"><strong>{job}</strong> at {employer}</p>
              <p class="hero__intro">{intro}</p>
              <p class="print-only">{print}</p>
              <div class="hero__actions">
                <a class="button button--primary explore" href="#work">{work}{down}</a>
                {resume}
              </div>
            </div>
            <div class="hero__figure">
              <div class="hero__orbit"><img class="poster" alt="" src="/phase.webp" width="1440" height="900"></div>
              <div class="systems" hidden data-fields role="group" aria-label="Choose a chaotic system">
                <span>Drag to rotate</span>
                <button type="button" aria-pressed="true">Lorenz</button>
                <button type="button" aria-pressed="false">Aizawa</button>
                <button type="button" aria-pressed="false">Thomas</button>
              </div>
            </div>
          </div>
          <div class="hero__base container">
            <div class="hero__location">{location}<time data-charlotte-time hidden></time></div>
            <div class="hero__profiles">{profiles}</div>
            <button class="open-field" type="button" data-js-only aria-controls="nav-sheet"><svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 3h7v7H3zm11 0h7v7h-7zM3 14h7v7H3zm11 0h7v7h-7z"/></svg>Explore</button>
            <a class="hall-link" href="{hall}">{museum}{hall_name}{arrow}</a>
          </div>
        </section>"##,
        arrow = icon("north-east", ""),
        museum = icon("museum", ""),
        name = text(c::SITE.name),
        job = text(c::HERO_ROLE),
        employer = text(c::row("wells-fargo").name),
        intro = text(c::HERO_INTRO),
        resume = resume_button("secondary", c::RESUME_HERO_LABEL),
        print = text(&print_contact_line()),
        location = text(c::SITE.location),
        work = c::EXPLORE,
        down = icon("down", ""),
        hall = c::HALL.href,
        hall_name = text(c::HALL.text)
    )
}

/// Months since the start of the first track year, counting that January as 1.
pub fn track_month(date: &str) -> i32 {
    let (year, month) = date.split_once('-').expect("YYYY-MM");
    let first: i32 = c::RECORD_YEARS[0].parse().unwrap();
    (year.parse::<i32>().unwrap() - first) * 12 + month.parse::<i32>().unwrap()
}

fn caption_json(parts: &[Part]) -> String {
    let items: Vec<String> = parts
        .iter()
        .map(|part| match part {
            Part::Text(value) => json_string(value),
            Part::Link { text, href } => format!("{{\"text\":{},\"href\":{}}}", json_string(text), json_string(href)),
        })
        .collect();
    format!("[{}]", items.join(","))
}

fn caption_html(parts: &[Part]) -> String {
    parts
        .iter()
        .map(|part| match part {
            Part::Text(value) => text(value),
            Part::Link { text: label, href } => format!("<a{}>{}</a>", attr("href", href), text(label)),
        })
        .collect()
}

fn record(build_month: &str) -> String {
    let mut out = String::new();
    out.push_str(&format!(
        "<section class=\"record\" id=\"record\"{}><div class=\"record__timeline\" data-record-timeline{}><div class=\"record__timeline-heading\"><h2 class=\"label\">{}</h2></div>",
        attr("aria-label", c::RECORD_LABEL),
        attr("data-toolbar-label", c::RECORD_TIMELINE),
        text(c::RECORD_TIMELINE)
    ));
    let months = 12 * c::RECORD_YEARS.len();
    for (index, row) in c::ROWS.iter().enumerate() {
        if index > 0 && row.group != c::ROWS[index - 1].group {
            out.push_str("<hr class=\"record__separator\" aria-hidden=\"true\">");
        }
        let start = track_month(row.start);
        let end = track_month(row.end.unwrap_or(build_month));
        let uses: Vec<&str> = c::SKILLS.iter().filter(|skill| skill.uses(row.id)).map(|skill| skill.id).collect();
        out.push_str(&format!(
            "<div class=\"record__row\"{}{}{}><div class=\"record__identity\"><span class=\"label\">{}</span><span class=\"small\">{}</span></div><span class=\"record__dates small\"><span aria-hidden=\"true\">{}</span><span class=\"visually-hidden\">{}</span></span>",
            attr("data-row", row.id),
            attr("data-uses", &uses.join(" ")),
            attr("data-caption", &caption_json(&c::row_caption(row))),
            text(row.name),
            text(row.title),
            text(row.dates_text),
            text(row.dates_spoken)
        ));
        // Place January at twelve o'clock. pathLength lets the dash use months.
        let offset = start - 1;
        let duration = (end - start + 1).max(0);
        out.push_str(&format!(
            r#"<svg viewBox="0 0 48 48" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="5">
            <circle cx="24" cy="24" r="19"/><circle cx="24" cy="24" r="19" pathLength="{months}" stroke-dasharray="{duration} {months}" stroke-dashoffset="-{offset}"/></svg></div>"#
        ));
    }
    out.push_str("</div>");
    // The support caption takes the most lines across the measured record widths.
    let tallest = c::row_caption(c::row("dominos-support"));
    out.push_str(&format!(
        "<div class=\"record__caption\"><p data-record-caption aria-live=\"polite\" aria-atomic=\"true\">{}</p><p class=\"record__caption-reserve\" aria-hidden=\"true\">{}</p></div>",
        text(c::DEFAULT_CAPTION),
        caption_html(&tallest)
    ));
    out.push_str(&format!(
        "<div class=\"record__skills\" aria-labelledby=\"record-skills-heading\" role=\"group\" data-record-skills{}><h2 class=\"visually-hidden\" id=\"record-skills-heading\">{}</h2>",
        attr("data-toolbar-label", c::RECORD_SKILLS),
        text(c::RECORD_SKILLS)
    ));
    for (group, label) in c::SKILL_GROUPS {
        let skills: Vec<(usize, &c::Skill)> =
            c::SKILLS.iter().enumerate().filter(|(_, skill)| skill.group == group).collect();
        let names: Vec<&str> = skills.iter().map(|(_, skill)| skill.name).collect();
        out.push_str(&format!(
            "<div class=\"record__skill-group\" data-skill-group=\"{group}\"><h3 class=\"record__skill-heading label\">{}</h3><p class=\"print-only\">{}</p>",
            text(label),
            text(&names.join(", "))
        ));
        for (position, (index, skill)) in skills.iter().enumerate() {
            if let Some(sublabel) = skill.sublabel {
                let previous = position.checked_sub(1).and_then(|p| skills[p].1.sublabel);
                if previous != Some(sublabel) {
                    out.push_str(&format!("<p class=\"record__sublabel small\">{}</p>", text(sublabel)));
                }
            }
            let used: Vec<&str> = skill.used_in.iter().map(|(row, _)| *row).collect();
            out.push_str(&format!(
                "<div class=\"record__skill label pl-{}\"{}{}{}>{}{}</div>",
                index + 1,
                attr("data-skill", skill.id),
                attr("data-uses", &used.join(" ")),
                attr("data-caption", &format!("[{}]", json_string(&c::skill_caption(skill)))),
                lamp("on", true),
                text(skill.name)
            ));
        }
        out.push_str("</div>");
    }
    out.push_str("</div></section>");
    out
}

fn work() -> String {
    let mut out = format!(
        r##"<section id="work" class="section" aria-labelledby="work-heading">
        <div class="highlights container" id="background">
          <header><h2 id="work-heading" tabindex="-1">{}</h2>
            <div class="highlights__links"><a href="#more-projects">More projects{}</a><a href="#experience">{}{}</a><a href="#record">{}{}</a></div>
          </header>"##,
        text(c::HEADING_WORK),
        icon("down", ""),
        text(c::HEADING_EXPERIENCE),
        icon("down", ""),
        text(c::INTRO_HEADING),
        icon("down", "")
    );
    for item in c::highlights() {
        out.push_str(&format!(
            r#"<a class="highlight"{}><div><h3>{}</h3><span class="small">{}</span></div>
              <p>{}<strong>{}</strong></p><span class="highlight__stack small">{}</span>{}</a>"#,
            attr("href", item.href),
            text(item.title),
            text(item.role),
            text(item.summary),
            text(item.result),
            text(item.stack),
            icon(if item.href.starts_with('#') { "down" } else { "north-east" }, "")
        ));
    }
    out.push_str(&format!(
        r##"<a class="highlight workflow" href="#agent-instructions"><h3>{}</h3><p>{}</p>{}</a>
        </div>
        <header class="container"><h2>{}</h2><p class="lead">{}</p></header>
        <div class="routing container" data-deck><nav aria-label="Work at Wells Fargo">"##,
        text(c::WORKFLOW_TITLE),
        text(c::WORKFLOW_SUMMARY),
        icon("down", ""),
        text(c::row("wells-fargo").name),
        text(c::WORK_INTRO)
    ));
    for (i, (panel, name)) in c::WORK_PANELS.iter().zip(["Matching", "Ingestion", "Screening", "Agents"]).enumerate() {
        out.push_str(&format!(r##"<a href="#{}" data-choice><span>0{}</span>{name}</a>"##, panel.id, i + 1));
    }
    out.push_str(&format!(
        r#"</nav><div class="test-bed">{}<div class="run" inert data-js-only><button type="button">Run sample</button><output aria-live="polite"></output>
        <input type="range" min="0" max="100" value="0" aria-label="Step through the sample"></div></div><div class="work__brief-panels" aria-live="polite">"#,
        artwork("work","M5 20L120 20 160 80H295M5 80H295M5 140H120L160 80")
    ));
    for panel in &c::WORK_PANELS {
        out.push_str(&format!(
            r#"<article class="brief-panel" data-beat id="{id}" aria-labelledby="{id}-heading">
                <h3 id="{id}-heading" tabindex="-1">{}</h3>
                <p>{}</p><p class="outcome">{}</p>
            </article>"#,
            text(panel.title),
            text(&panel.problem.join(" ")),
            text(panel.outcome),
            id = panel.id
        ));
    }
    out.push_str(&format!(
        r#"</div></div><p class="work__disclaimer container small">{}</p></section>"#,
        text(c::WORK_DISCLAIMER)
    ));
    out
}

fn what_it_shows(statements: &[&str], heading: &str) -> String {
    let mut out = format!(
        "<div class=\"what-it-shows\"><{heading} class=\"label\">{}</{heading}><ul class=\"what-it-shows__items\">",
        text(c::MODEL_WHAT_IT_SHOWS)
    );
    for (index, statement) in statements.iter().enumerate() {
        out.push_str(&format!(
            "<li class=\"what-it-shows__item\"><span class=\"what-it-shows__lamp\" data-model-lamp=\"{}\" data-js-only>{}</span><span class=\"measure\">{}</span></li>",
            index + 1,
            lamp("off", false),
            text(statement)
        ));
    }
    out.push_str("</ul><p class=\"visually-hidden\" aria-live=\"polite\" data-model-announcement></p></div>");
    out
}

fn statements(model: Model) -> [&'static str; 3] {
    match model {
        Model::Approval => c::APPROVAL_STATEMENTS,
        Model::Reconciler => c::RECONCILER.statements,
    }
}

fn figure(model: Model, prefix: &str, labelled_by: &str) -> String {
    match model {
        Model::Approval => approval_figure(prefix, labelled_by),
        Model::Reconciler => reconciler_figure(prefix, labelled_by),
    }
}

fn experiment(project: &Project, prefix: &str, title: &str, heading: &str) -> String {
    format!(
        r#"<div class="experiment">{}{}</div>"#,
        figure(project.model, prefix, title),
        what_it_shows(&statements(project.model), heading)
    )
}

fn projects() -> String {
    let mut out = format!(
        r#"<section class="section" id="projects" aria-labelledby="projects-heading">
        <header class="container"><h2 id="projects-heading" tabindex="-1">{}</h2><p class="lead">{}</p></header>
        <div class="project-shelf">"#,
        text(c::HEADING_PROJECTS),
        text(c::PROJECTS_INTRO)
    );
    for project in &c::PROJECTS {
        let heading = format!("{}-heading", project.id);
        let trace = if project.model == Model::Approval {
            "M20 10Q150 300 280 10M20 150Q150 -140 280 150"
        } else {
            "M50 40L150 10 250 40V120L150 150 50 120ZM50 40L150 70L250 40M150 70V150"
        };
        out.push_str(&format!(
            r#"<article class="model-panel" id="{id}" aria-labelledby="{heading}">
                <a class="project-cover"{href}>
                <h3 id="{heading}" tabindex="-1">{title}{arrow}</h3><p>{context}</p>{art}
                <span class="model-panel__link">{link}{arrow}</span></a>
                <details class="lab" name="projects"><summary aria-label="Try the model for {title}"><span>Try the model</span></summary>
                  <div class="project-notes container"><p class="outcome">{outcome}</p><p>{problem} {note}</p>{model}</div>
                </details>
            </article>"#,
            id = project.id, art=artwork(project.id,trace),title=text(project.title), arrow=icon("north-east",""),
            context=text(project.context),problem=text(project.problem),
            model=experiment(project,"home",&heading,"h4"),outcome=text(project.outcome),note=text(project.note),
            href=attr("href",project.href),link=text(c::CASE_STUDY_LINK)
        ));
    }
    out.push_str(
        r#"</div><section id="more-projects" class="section container" aria-labelledby="more-projects-heading">
        <div><h3 id="more-projects-heading" tabindex="-1">More projects</h3>
        <p>What’s live and what’s in the pipeline.</p></div><div class="project-groups">"#,
    );
    for group in &c::MORE_PROJECTS {
        let open = if group.id == "home-projects" { " open" } else { "" };
        out.push_str(&format!(
            r#"<details id="{}"{open}><summary>{} <span class="small">{}</span></summary><dl>"#,
            group.id,
            text(group.name),
            group.items.len()
        ));
        for (name, status, description) in group.items {
            out.push_str(&format!(
                r#"<div><dt>{} <span class="small">{}</span></dt><dd>{}</dd></div>"#,
                text(name),
                text(status),
                text(description)
            ));
        }
        out.push_str("</dl></details>");
    }
    out.push_str("</div></section></section>");
    out
}

fn builds() -> String {
    let mut out = format!(
        r#"<section class="section" id="builds" aria-labelledby="builds-heading"><header class="container"><h2 id="builds-heading" tabindex="-1">{}</h2><p class="lead">{}</p></header><div class="collection container" data-deck><nav aria-label="Personal builds">"#,
        text(c::HEADING_BUILDS),
        text(c::FEATURE_INTRO)
    );
    for (id, title) in c::FEATURES.iter().map(|f| (f.id, f.title)).chain(c::BUILDS.iter().map(|b| (b.id, b.name))) {
        out.push_str(&format!(r##"<a data-choice href="#{id}">{}</a> "##, text(title)));
    }
    out.push_str(&format!(
        r#"</nav>{}<div class="descriptions"><div class="features">"#,
        artwork("voxels", "M150 15L225 60V120L150 150 75 120V60ZM75 60L150 96L225 60M150 96V150")
    ));
    for feature in &c::FEATURES {
        let credit = feature
            .credit
            .map(|parts| format!(r#"<p class="credit">{}</p>"#, caption_html(&parts())))
            .unwrap_or_default();
        out.push_str(&format!(
            r##"<article id="{id}" aria-labelledby="{id}-heading"><header><h3 id="{id}-heading" tabindex="-1">{}</h3><p class="label">{}</p></header><p class="lead">{}</p>{credit}</article>"##,
            text(feature.title), text(feature.context), text(feature.body), id = feature.id
        ));
    }
    out.push_str(&format!(
        r#"</div><div class="app-collection"><p class="build-intro">{}</p>"#,
        text(&c::BUILDS_INTRO.join(" "))
    ));
    for build in &c::BUILDS {
        out.push_str(&format!(
            r#"<details class="build" id="{}"><summary><span>{}</span> <span>{}</span>"#,
            build.id,
            text(build.name),
            text(build.context)
        ));
        if let Some((word, lit)) = build.status {
            out.push_str(&format!(
                "<span class=\"label\"><span class=\"lamp\" data-state=\"{}\" aria-hidden=\"true\"></span>{}</span>",
                if lit { "on" } else { "off" },
                text(word)
            ));
        }
        out.push_str("</summary><div class=\"build-body\">");
        if let Some(started) = build.started {
            out.push_str(&format!("<dl><dt>{}</dt><dd>{}</dd></dl>", text(c::BUILD_FACT_STARTED), text(started)));
        }
        out.push_str("<div><dl class=\"measure\">");
        let how = build.how_its_built.join(" ");
        for (label, value) in c::BUILD_OUTLINE.iter().zip([build.what_it_does, how.as_str(), build.one_idea]) {
            out.push_str(&format!("<dt>{}</dt><dd>{}</dd>", text(label), text(value)));
        }
        out.push_str(&format!(
            "</dl><p><span class=\"visually-hidden\">{}</span> {}</p>",
            text(c::BUILD_STACK_PREFIX),
            text(&build.stack.join(", "))
        ));
        if build.show_excerpt {
            let excerpt = &build.excerpt;
            out.push_str(&format!(
                "<details><summary>{}</summary><div class=\"model-window\"><div class=\"model-window__header label\"><span>{}</span><span>{}</span></div><pre class=\"data\" tabindex=\"0\" role=\"region\"{}><code>{}</code></pre></div><p>{}</p></details>",
                text(&c::excerpt_summary(excerpt.caption)),
                text(excerpt.path),
                text(excerpt.language),
                attr("aria-label", &c::excerpt_region_label(excerpt.path)),
                text(excerpt.text.strip_suffix('\n').unwrap_or(excerpt.text)),
                text(&c::excerpt_note(excerpt.first_line, excerpt.last_line))
            ));
        }
        if !build.source_url.is_empty() {
            out.push_str(&format!(
                "<a{}{} rel=\"noopener\">{}</a>",
                attr("href", build.source_url),
                attr("aria-label", &c::source_aria_label(build.name)),
                text(c::SOURCE_TEXT)
            ));
        }
        out.push_str("</div></div></details>");
    }
    out.push_str(&format!("</div></div></div><p class=\"container small\">{}</p>", text(&c::notes_line())));
    out.push_str("</section>");
    out
}

fn site_flow() -> String {
    let id = "how-this-site-was-made";
    let mut out = format!(
        r#"<section class="site-flow section" id="process"><div class="container">
          <header><h2 id="{id}" tabindex="-1">{}</h2><p class="lead">{}</p><dl>"#,
        text(c::SITE_FLOW_TITLE),
        text(c::SITE_FLOW_LEAD)
    );
    for (label, value) in c::SITE_FACTS {
        out.push_str(&format!("<div><dt>{}</dt><dd>{}</dd></div>", text(label), text(value)));
    }
    out.push_str("</dl>");
    if !c::SITE_SOURCE_URL.is_empty() {
        out.push_str(&format!(
            r#"<a{}{} rel="noopener">{}</a>"#,
            attr("href", c::SITE_SOURCE_URL),
            attr("aria-label", &c::source_aria_label(c::SITE_FLOW_TITLE)),
            text(c::SOURCE_TEXT)
        ));
    }
    out.push_str(&format!(
        r#"</header><figure aria-labelledby="{id}"><div class="flow-diagram">{}<ol{} role="list">"#,
        artwork("process", "M10 80H290M30 40V120M90 40V120M150 40V120M210 40V120M270 40V120"),
        attr("aria-label", c::SITE_FLOW_STAGES_LABEL)
    ));
    for (name, role) in c::SITE_FLOW_STAGES {
        out.push_str(&format!("<li><b>{}</b><small>{}</small></li>", text(name), text(role)));
    }
    out.push_str(&format!(
        "</ol></div><figcaption>{}</figcaption></figure></div></section>",
        text(c::SITE_FLOW_CAPTION)
    ));
    out
}

fn experience(build_month: &str) -> String {
    let mut out = format!(
        r#"<section class="section" id="experience" aria-labelledby="experience-heading"><div class="container">
        <header><h2 id="experience-heading" tabindex="-1">{}</h2><p class="lead">{}</p></header>
        <div class="career" data-deck><nav aria-label="Select a role">"#,
        text(c::HEADING_EXPERIENCE),
        text(c::SITE.summary)
    );
    for role in &c::EXPERIENCE {
        let row = c::row(role.row);
        out.push_str(&format!(
            r##"<a data-choice href="#{}"><span>{}</span><b>{}</b>{}</a>"##,
            row.id,
            &row.start[..4],
            text(row.name),
            text(row.title)
        ));
    }
    out.push_str(&format!(
        r#"</nav>{}<div class="line" aria-live="polite">"#,
        artwork("career", "M30 5V85Q30 120 60 120H275M30 80H275M30 40H275")
    ));

    for role in &c::EXPERIENCE {
        let row = c::row(role.row);
        out.push_str(&format!(
            r#"<article class="history-entry" data-beat="{}" id="{id}" aria-labelledby="{id}-heading"><div class="history-entry__heading" data-scene data-enter>
            <p class="folio">{}</p><h3 id="{id}-heading" tabindex="-1">{}</h3><p class="lead">{}</p>
            </div><ul class="history-entry__list" role="list">"#,
            &row.start[..4],text(row.dates_text),text(row.name),text(row.title),id = row.id
        ));
        for bullet in role.bullets {
            out.push_str(&format!("<li>{}</li>", text(bullet)));
        }
        out.push_str("</ul></article>");
    }
    out.push_str(&format!(
        r#"</div></div><details class="skills"><summary>{}</summary>{}</details></div></section>"#,
        text(c::INTRO_HEADING),
        record(build_month)
    ));
    out
}

fn education() -> String {
    let mut out = format!(
        r##"<section class="section" id="education" data-deck aria-labelledby="education-heading"><div class="container">
            <h2 id="education-heading" tabindex="-1">{}</h2>{}<nav aria-label="Study path"><a href="#bootcamp" data-choice>Bootcamp</a><a href="#college" data-choice>College</a></nav><div class="schools" aria-live="polite">"##,
        text(c::HEADING_EDUCATION),
        artwork("logic", "M20 30L100 30V130H180V30H260V130H280")
    );
    for (school, id) in c::schools().into_iter().zip(["bootcamp", "college"]) {
        out.push_str(&format!(
            r#"<article class="history-entry" id="{id}" aria-labelledby="{id}-heading"><h3 id="{id}-heading" tabindex="-1">{}</h3><p class="lead">{}</p>"#,
            text(school.name),
            text(school.title)
        ));
        if let Some(dates) = school.dates {
            out.push_str(&format!(r#"<p class="small">{}</p>"#, text(dates)));
        }
        out.push_str(&format!("<p>{}</p></article>", text(school.body)));
    }
    out.push_str("</div></div></section>");
    out
}

fn contact(linkedin_url: &str) -> String {
    let mut out = format!(
        "<section class=\"section\" id=\"contact\" aria-labelledby=\"contact-heading\"><div class=\"container\">{}<header><h2 id=\"contact-heading\" tabindex=\"-1\">{}</h2><p class=\"contact__location lead\">{}</p></header><ul class=\"contact__rows\" role=\"list\">",
        artwork("contact", "M40 35H260V125H40ZM40 35L150 90L260 35"),
        text(c::HEADING_CONTACT),
        text(c::SITE.location)
    );
    // Email, with its copy action.
    out.push_str(&format!(
        "<li class=\"contact-row\" data-copy-row=\"email\"><span class=\"visually-hidden\">Email</span><a class=\"contact-row__value lead\"{}{}>{}</a>",
        attr("href", c::SITE.email_href),
        attr("data-copy-value", c::SITE.email),
        text(c::SITE.email)
    ));
    out.push_str(&button(
        Button {
            class: "contact-row__action",
            icon: Some("copy"),
            attrs: &[("aria-label", c::COPY_EMAIL_ARIA_LABEL), ("data-copy-button", "true"), ("data-js-only", "true")],
            ..Default::default()
        },
        &format!("<span data-copy-label>{}</span>{}", text(c::COPY_LABEL), lamp("off", false)),
    ));
    out.push_str(&format!(
        "<p class=\"contact-row__error small\" data-copy-error hidden></p><p class=\"visually-hidden\"{} aria-live=\"polite\" aria-atomic=\"true\"></p></li>",
        attr("data-copy-announcement", c::COPY_EMAIL_ANNOUNCEMENT)
    ));
    // Profiles.
    let mut profiles = Vec::new();
    if !linkedin_url.is_empty() {
        let shown = linkedin_url.trim_start_matches("https://").trim_start_matches("www.");
        profiles.push((c::LINKEDIN_TEXT, linkedin_url, shown.to_string()));
    }
    profiles.push((c::GITHUB.text, c::GITHUB.href, c::GITHUB.href.trim_start_matches("https://").to_string()));
    for (label, href, shown) in profiles {
        out.push_str(&format!(
            "<li class=\"contact-row\"><span class=\"contact-row__label label\">{}</span><a class=\"contact-row__value lead inline-link--external\"{} rel=\"me noopener\">{}{}</a></li>",
            text(label),
            attr("href", href),
            text(&shown),
            icon("external", "")
        ));
    }
    // Downloads.
    for (label, download, action, icon_name) in [
        (c::RESUME.label, &c::RESUME, c::DOWNLOAD_ACTION, "download"),
        (c::CONTACT_CARD_LABEL, &c::VCARD, c::VCARD.label, "card"),
    ] {
        out.push_str(&format!(
            "<li class=\"contact-row\"><span class=\"contact-row__label label\">{}</span><a class=\"contact-row__value lead\"{}{}>{}</a>",
            text(label),
            attr("href", download.href),
            attr("download", download.filename),
            text(download.filename)
        ));
        out.push_str(&button(
            Button {
                class: "contact-row__action",
                href: Some(download.href),
                icon: Some(icon_name),
                attrs: &[("download", download.filename)],
                ..Default::default()
            },
            &text(action),
        ));
        out.push_str("</li>");
    }
    out.push_str("</ul></div></section>");
    out
}

// ---------------------------------------------------------------------------------------------
// Model figures (resting state)

fn model_figure(
    model: &str,
    instance: &str,
    labelled_by: &str,
    task: &str,
    caption: &str,
    controls: &str,
    diagram: &str,
) -> String {
    format!(
        "<figure class=\"model-figure\" id=\"{instance}\"{} data-model=\"{model}\"><p class=\"lead\">{}</p><div class=\"model-figure__controls\">{controls}<span class=\"visually-hidden\" id=\"{instance}-loading\">{}</span></div><div class=\"model-figure__diagram\">{diagram}</div><div class=\"model-log data\" role=\"log\" aria-live=\"polite\" data-model-log data-js-only><div data-log-line>{}</div></div><figcaption class=\"small\">{}</figcaption><p class=\"small\" data-nojs-note>{}</p><div class=\"model-figure__load-failure\" data-model-load-failure hidden><p class=\"small\">{}</p>{}</div></figure>",
        attr("aria-labelledby", labelled_by),
        text(task),
        text(c::MODEL_LOADING),
        text(c::MODEL_READY),
        text(caption),
        text(c::MODEL_NO_JS_NOTE),
        text(c::MODEL_LOAD_FAILURE),
        button(Button { attrs: &[("data-model-retry", "true")], ..Default::default() }, &text(c::MODEL_RETRY)),
    )
}

fn switch(label: &str, checked: bool, aria_label: &str, extra: &[(&str, &str)]) -> String {
    format!(
        "<button type=\"button\" class=\"model-switch label\" role=\"switch\" aria-checked=\"{checked}\"{}{}><span>{}</span><span class=\"model-switch__track\" aria-hidden=\"true\"><span class=\"model-switch__thumb\" data-switch-thumb></span></span><span class=\"small\" data-switch-value aria-hidden=\"true\">{}</span></button>",
        attr("aria-label", aria_label),
        attrs(extra),
        text(label),
        if checked { c::ON } else { c::OFF }
    )
}

fn tile(
    name: &str,
    state: &str,
    state_text: Option<(&str, &str)>,
    label_id: Option<&str>,
    labels_hidden: bool,
    inner: &str,
) -> String {
    let hidden = if labels_hidden { " aria-hidden=\"true\"" } else { "" };
    let id = label_id.map(|id| attr("id", id)).unwrap_or_default();
    let mut out = format!(
        "<div class=\"model-tile\" data-state=\"{state}\"><div class=\"label\"{id}{hidden}>{}</div>",
        text(name)
    );
    if let Some((icon_markup, value)) = state_text {
        out.push_str(&format!(
            "<div class=\"small model-tile__state\"{hidden}>{icon_markup}<span data-tile-state>{}</span></div>",
            text(value)
        ));
    }
    out.push_str(inner);
    out.push_str("</div>");
    out
}

fn approval_figure(prefix: &str, labelled_by: &str) -> String {
    let instance = format!("{prefix}-approval");
    let loading = format!("{instance}-loading");
    let mut controls = String::from(r#"<div class="approval__actions" data-js-only>"#);
    for (action, label) in [
        ("propose", "Propose move"),
        ("edit", "Edit task"),
        ("approve", "Approve"),
        ("reject", "Reject"),
        ("reset", c::MODEL_RESET),
    ] {
        controls.push_str(&button(
            Button {
                attrs: &[
                    ("data-approval", action),
                    ("data-model-control", "true"),
                    ("aria-disabled", "true"),
                    ("aria-describedby", &loading),
                ],
                ..Default::default()
            },
            &text(label),
        ));
    }
    controls.push_str("</div>");
    let diagram = format!(
        r#"<div class="approval__board" role="group" aria-label="Cadence board">
            <div class="approval__lane" data-lane="Draft"><span>Draft</span>
              <div class="approval__task"><strong>Launch brief</strong><span class="small" data-version>Version 1</span></div>
            </div>
            <div class="approval__lane" data-lane="Review"><span>Review</span></div>
          </div>
          <p id="{instance}-proposal" class="approval__proposal">No pending move</p>"#
    );
    model_figure("approval", &instance, labelled_by, c::APPROVAL_TASK, c::APPROVAL_CAPTION, &controls, &diagram)
}

fn reconciler_figure(prefix: &str, labelled_by: &str) -> String {
    let instance = format!("{prefix}-reconciler");
    let loading = format!("{instance}-loading");
    let copy = &c::RECONCILER;
    let lock = c::RECON_INITIAL_LOCK;
    let disabled: [(&str, &str); 2] = [("aria-disabled", "true"), ("aria-describedby", &loading)];

    let stepper_button = |label: &str, data: &str, icon_name: &str| {
        button(
            Button {
                icon: Some(icon_name),
                attrs: &[
                    ("aria-label", label),
                    (data, "true"),
                    ("data-model-control", "true"),
                    disabled[0],
                    disabled[1],
                ],
                ..Default::default()
            },
            "",
        )
    };
    let mut controls = format!(
        "<div class=\"recon__controls\"><div class=\"recon__stepper\" role=\"group\" aria-labelledby=\"{instance}-desired-label\" data-js-only><div class=\"label\" id=\"{instance}-desired-label\">{}</div><div class=\"recon__stepper-buttons\">{}<span class=\"readout-number recon__count\" id=\"{instance}-desired-count\" data-recon-count>{}</span>{}</div></div>",
        text(copy.desired_sessions),
        stepper_button(copy.remove_session, "data-recon-remove", "minus"),
        c::RECON_INITIAL_DESIRED,
        stepper_button(copy.add_session, "data-recon-add", "plus"),
    );
    controls.push_str(&button(
        Button {
            class: "recon__surge",
            attrs: &[
                ("data-recon-surge", "true"),
                ("data-model-control", "true"),
                ("data-js-only", "true"),
                disabled[0],
                disabled[1],
            ],
            ..Default::default()
        },
        &format!(r#"{0}<span>{1}</span>"#, icon("play", ""), text(copy.surge)),
    ));
    controls.push_str(&button(
        Button {
            class: "recon__stall",
            attrs: &[
                ("data-recon-stall", "true"),
                ("data-model-control", "true"),
                ("data-js-only", "true"),
                disabled[0],
                disabled[1],
            ],
            ..Default::default()
        },
        &format!(
            "{}{}<span data-recon-stall-label>{}</span>",
            icon("pause", "recon__pause"),
            icon("play", "recon__play"),
            text(&c::recon_stall(lock))
        ),
    ));
    controls.push_str(&button(
        Button {
            class: "recon__reset",
            icon: Some("reset"),
            attrs: &[
                ("data-model-reset", "true"),
                ("data-model-control", "true"),
                ("data-js-only", "true"),
                disabled[0],
                disabled[1],
            ],
            ..Default::default()
        },
        &text(c::MODEL_RESET),
    ));
    for (id, value) in [
        ("epoch-limit", copy.epoch_limit),
        ("stalling", copy.controller_stalled),
        ("stopped", copy.worker_stopped),
        ("starting", copy.worker_starting),
    ] {
        controls.push_str(&format!("<span hidden id=\"{instance}-{id}\">{}</span>", text(value)));
    }
    controls.push_str("</div>");

    let mut diagram = format!(
        r#"<div class="recon__diagram" data-recon-diagram data-active="{lock}"><div class="recon__controllers">"#
    );
    for controller in ["A", "B"] {
        let (status, state_text) = if controller == lock {
            ("active", c::recon_controller_active(c::RECON_INITIAL_EPOCH))
        } else {
            ("standby", copy.controller_standby.to_string())
        };
        diagram.push_str(&format!(
            r#"<div class="recon__controller" data-recon-controller="{controller}">{}</div>"#,
            tile(&c::recon_controller(controller), status, Some(("", &state_text)), None, false, "")
        ));
        if controller == "A" {
            diagram.push_str(&format!(
                r#"<div class="recon__lock small"><svg viewBox="0 0 20 20" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="2"><rect x="4" y="9" width="12" height="9" rx="2"/><path d="M6 9V6a4 4 0 0 1 8 0v3"/></svg><span data-recon-lock>{}</span></div>"#,
                text(&c::recon_lock(lock))
            ));
        }
    }
    diagram.push_str("</div>");
    let mut racks = String::new();
    let mut workers = String::new();
    for (index, &(sessions, running)) in c::RECON_INITIAL_WORKERS.iter().enumerate() {
        let worker = index as u32 + 1;
        let label_id = format!("{instance}-worker-{worker}");
        let (status, state_text) = if running {
            ("running", c::recon_worker_running(sessions))
        } else {
            ("stopped", copy.worker_stopped.to_string())
        };
        racks.push_str(&format!(
            r##"<g transform="translate({} 336)" data-rack="{worker}" data-state="{status}"><use href="#chassis"/>"##,
            150 + index * 300
        ));
        for slot in 0..c::RECON_SEGMENTS {
            let occupied = if slot * c::RECON_BATCH < sessions { " data-occupied" } else { "" };
            racks.push_str(&format!(
                r##"<g transform="rotate({})" data-recon-slot{occupied}><use href="#bay"/><use class="session" href="#session"/></g>"##,
                slot * 360 / c::RECON_SEGMENTS
            ));
        }
        racks.push_str("</g>");
        let hot = switch(
            copy.hot,
            false,
            &format!("{} running hot", c::recon_worker(worker)),
            &[
                disabled[0],
                disabled[1],
                ("data-recon-hot", "true"),
                ("data-model-control", "true"),
                ("data-js-only", "true"),
            ],
        );
        workers.push_str(&format!(
            r#"<div class="recon__worker" role="group" aria-labelledby="{label_id}" data-recon-worker="{worker}">{}</div>"#,
            tile(&c::recon_worker(worker), status, Some(("", &state_text)), Some(&label_id), false, &hot)
        ));
    }
    diagram.push_str(&include_str!("../web/art/citadel.svg").replace("<!-- workers -->", &racks));
    diagram.push_str(&format!(
        r#"<div class="recon__workers">{workers}</div><div class="recon__status label">
          <span><span data-recon-running>{}</span> running</span>
          <span class="recon__waiting" hidden><span data-readout-value>0</span> {}</span>
          <span class="recon__refusal" data-recon-refusal hidden>{}</span>
        </div></div>"#,
        c::RECON_INITIAL_DESIRED,
        text(copy.waiting),
        text(copy.refusal)
    ));
    model_figure("reconciler", &instance, labelled_by, copy.task, copy.caption, &controls, &diagram)
}

// ---------------------------------------------------------------------------------------------
// Case studies

fn treno_launch() -> String {
    let glyphs = [
        "M3 6h12v12H3z M15 10l6-3v10l-6-3",
        "M5 3h10l4 4v14H5z M14 3v5h5 M9 12h6 M9 16h5",
        "M3 5h18v14H3z M9 5v14 M15 5v14 M5 9h2 M11 12h2 M17 9h2",
        "M3 6h18v12H3z M10 9l5 3-5 3z M6 3v3 M12 3v3 M18 3v3 M6 18v3 M12 18v3 M18 18v3",
        "M3 4h18v12H3z M12 16v5 M8 21h8 M7 12l4-4 3 3 3-3",
        "M3 5h18v14H3z M3 6l9 7 9-7",
    ];
    let mut out = String::from(
        r#"<div class="kinetic" data-art="launch" data-js-only><div class="launch-path" role="group" aria-label="A launch in Treno" inert>"#,
    );
    for ((app, step), path) in c::TRENO_LAUNCH.iter().zip(glyphs) {
        out.push_str(&format!(
            r#"<button type="button" data-launch="{}" aria-controls="scrub-description"><svg viewBox="0 0 24 24" aria-hidden="true" fill="none" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"><path d="{path}"/></svg><span>{}</span></button>"#,
            text(step), text(app)
        ));
    }
    out.push_str("</div></div><noscript><ol>");
    for (app, step) in c::TRENO_LAUNCH {
        out.push_str(&format!("<li><strong>{}</strong> {}</li>", text(app), text(step)));
    }
    out.push_str("</ol></noscript>");
    out
}

fn treno_suite() -> String {
    let mut out = String::from(
        r##"<section id="suite" aria-labelledby="suite-heading"><h2 id="suite-heading" tabindex="-1">The 14 apps</h2>
          <p class="lead">I’m designing these apps to share one search, one set of permissions and a history of how the work changed. <a href="#progress">See what I’ve built so far</a></p>
          <div class="suite-groups">"##,
    );
    for (category, apps) in c::TRENO_SUITE {
        out.push_str(&format!("<div><h3>{}</h3><dl>", text(category)));
        for (app, description) in apps {
            out.push_str(&format!("<div><dt>{}</dt><dd>{}</dd></div>", text(app), text(description)));
        }
        out.push_str("</dl></div>");
    }
    out.push_str("</div></section>");
    out
}

fn case_study(project: &Project) -> String {
    let approval = project.model == Model::Approval;
    let heading = "case-study-title";
    let (glyph, action, story) = if approval {
        ("M20 80H280M90 55L115 80L90 105M190 55L215 80L190 105", "Try an AI approval", "workflow")
    } else {
        ("M40 20V140H260V20ZM95 20V140M150 20V140M205 20V140", "Simulate a surge", "placement")
    };
    let (instruction, start, end) = if approval {
        ("Follow a launch", "Kickoff call", "Delivery")
    } else {
        ("Drag to group 60 runtimes", "5 per cell", "60 per cell")
    };
    let down = icon("down", "");
    let actions = match &project.roadmap {
        Some(link) => format!(
            r##"<a class="button"{}>{}{down}</a><a href="#model">{action}</a>"##,
            attr("href", link.href),
            text(link.text)
        ),
        None => format!(r##"<a class="button" href="#model">{action}{down}</a>"##),
    };
    let foreword = format!(
        r#"<div class="foreword"><p class="lead">{}</p><div class="case-links">{actions}</div></div>"#,
        text(project.page_context)
    );
    let mut out = format!(
        r##"<article class="case-study {id}" aria-labelledby="{heading}">
          <header class="prologue"><div class="container">
            <a class="back"{back}>{down}{links}</a>
            <h1 id="{heading}">{title}</h1>{before}
            <div class="instrument">
              {art}
              <div class="scrub" inert data-js-only>
                <output id="scrub-description" for="scrub" aria-live="off"></output>
                <div class="scrub__actions"><label for="scrub">{instruction}</label><button type="button" aria-controls="scrub">Play</button></div>
                <input id="scrub" type="range" min="0" max="100" value="0">
                <span>{start}</span><span>{end}</span>
              </div>
            </div>
            {after}
          </div></header>
          <div class="container"><dl class="facts">"##,
        id = project.id,
        back = attr("href", c::CASE_STUDY_BACK.href),
        links = text(c::CASE_STUDY_BACK.text),
        title = text(project.title),
        before = if approval { &foreword } else { "" },
        after = if approval { "" } else { &foreword },
        art = if approval { treno_launch() } else { artwork("capacity", glyph) }
    );
    let mut labels = c::FACT_LABELS;
    if approval {
        labels[2] = "Vision";
    }
    for (label, value) in labels.iter().zip([project.role, project.stack, project.outcome]) {
        out.push_str(&format!("<div><dt>{}</dt><dd>{}</dd></div>", text(label), text(value)));
    }
    out.push_str("</dl>");
    if approval {
        out.push_str(&treno_suite());
    }
    out.push_str(&format!(r#"<div class="narrative" data-sequence>{}<div class="chapters">"#, artwork(story, glyph)));
    for (i, section) in project.sections.iter().enumerate() {
        if section.id == "limits" {
            out.push_str(&format!(
                r#"</div></div><section class="demonstration" id="model" aria-labelledby="model-heading" tabindex="-1">
                <h2 id="model-heading">{action}</h2>{}</section>"#,
                experiment(project, "cs", "model-heading", "h3")
            ));
        }
        out.push_str(&format!(
            r#"<section class="chapter" data-beat id="{id}" aria-labelledby="{id}-heading">
              <span class="folio" aria-hidden="true">0{}</span>
              <h2 id="{id}-heading" tabindex="-1">{}</h2><div class="prose" data-scene data-enter>"#,
            i + 1,
            text(section.title),
            id = section.id
        ));
        for block in section.blocks {
            match block {
                Block::Paragraph(value) => out.push_str(&format!("<p>{}</p>", text(value))),
                Block::Unordered(items) => {
                    out.push_str("<ul role=\"list\">");
                    for item in *items {
                        out.push_str(&format!("<li>{}</li>", text(item)));
                    }
                    out.push_str("</ul>");
                }
            }
        }
        out.push_str("</div></section>");
    }
    out.push_str("</div><div class=\"pager\"><div class=\"container\">");
    let index = c::PROJECTS.iter().position(|item| item.id == project.id).unwrap();
    if index > 0 {
        let previous = &c::PROJECTS[index - 1];
        out.push_str(&format!(
            "<a class=\"pager__previous lead\"{}>Previous: {}</a>",
            attr("href", previous.href),
            text(previous.title)
        ));
    }
    match c::PROJECTS.get(index + 1) {
        Some(next) => out.push_str(&format!(
            "<a class=\"pager__next lead\"{}>Next: {}</a>",
            attr("href", next.href),
            text(next.title)
        )),
        None => out.push_str(&format!(
            "<a class=\"pager__next lead\"{}>{}</a>",
            attr("href", c::BACK_TO_PORTFOLIO.href),
            text(c::BACK_TO_PORTFOLIO.text)
        )),
    }
    out.push_str("</div></div></article>");
    out
}

// ---------------------------------------------------------------------------------------------
// Metadata files

pub fn person_json_ld(linkedin_url: &str) -> String {
    let mut same_as = vec![json_string(c::GITHUB.href)];
    if !linkedin_url.is_empty() {
        same_as.push(json_string(linkedin_url));
    }
    let alumni: Vec<String> = c::schools()
        .iter()
        .map(|school| format!("{{\"@type\":\"EducationalOrganization\",\"name\":{}}}", json_string(school.name)))
        .collect();
    let knows: Vec<String> = c::SKILLS.iter().map(|skill| json_string(skill.name)).collect();
    format!(
        "{{\"@context\":\"https://schema.org\",\"@type\":\"Person\",\"name\":{},\"jobTitle\":{},\"url\":{},\"email\":{},\"address\":{{\"@type\":\"PostalAddress\",\"addressLocality\":{},\"addressRegion\":{},\"addressCountry\":{}}},\"sameAs\":[{}],\"alumniOf\":[{}],\"knowsAbout\":[{}]}}",
        json_string(c::SITE.name),
        json_string(c::SITE.job_title),
        json_string(&format!("{}/", c::SITE_ORIGIN)),
        json_string(c::SITE.email),
        json_string(c::SITE.city),
        json_string(c::SITE.region),
        json_string(c::SITE.country),
        same_as.join(","),
        alumni.join(","),
        knows.join(",")
    )
}

pub fn vcard(linkedin_url: &str) -> String {
    let mut lines = vec![
        "BEGIN:VCARD".to_string(),
        "VERSION:3.0".to_string(),
        format!("N:{};{};;;", c::SITE.last_name, c::SITE.first_name),
        format!("FN:{}", c::SITE.name),
        format!("TITLE:{}", c::SITE.job_title),
        format!("EMAIL;TYPE=INTERNET:{}", c::SITE.email),
        format!("ADR:;;;{};{};;{}", c::SITE.city, c::SITE.region, c::SITE.country),
        format!("URL:{}/", c::SITE_ORIGIN),
        format!("URL:{}", c::GITHUB.href),
    ];
    if !linkedin_url.is_empty() {
        lines.push(format!("URL:{linkedin_url}"));
    }
    lines.push("END:VCARD".to_string());
    lines.push(String::new());
    lines.join("\r\n")
}

pub fn sitemap_urls() -> Vec<String> {
    let mut urls = vec![format!("{}/", c::SITE_ORIGIN)];
    urls.extend(c::PROJECTS.iter().map(|project| format!("{}{}", c::SITE_ORIGIN, project.href)));
    urls
}

pub fn sitemap() -> String {
    let mut out = String::from(
        "<?xml version=\"1.0\" encoding=\"UTF-8\"?>\n<urlset xmlns=\"http://www.sitemaps.org/schemas/sitemap/0.9\">\n",
    );
    for url in sitemap_urls() {
        out.push_str(&format!("  <url><loc>{url}</loc></url>\n"));
    }
    out.push_str("</urlset>\n");
    out
}

pub fn robots() -> String {
    format!("User-agent: *\nAllow: /\nSitemap: {}/sitemap.xml\n", c::SITE_ORIGIN)
}
