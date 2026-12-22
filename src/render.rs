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
        Page::Home => &["figure", "home", "sections", "base"],
        Page::NotFound => &["sections", "base"],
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
    out.push_str("<noscript><link rel=\"stylesheet\" href=\"/noscript.css\"></noscript>");
    for name in page_styles(page) {
        out.push_str(&format!("<link rel=\"stylesheet\"{}>", attr("href", assets.style(name))));
    }
    out.push_str("</head><body>");
    out.push_str(&button(
        Button { variant: "primary", class: "skip-link", href: Some(c::NAV_SKIP_HREF), ..Default::default() },
        &text(c::NAV_SKIP),
    ));
    out.push_str(&nav(matches!(page, Page::Home)));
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
                "<a class=\"site-nav__link label\" href=\"/#{id}\" data-section-link=\"{id}\">{}</a>",
                text(link.text),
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

fn nav(home: bool) -> String {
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
    let hall = if home {
        format!(
            r#"<a class="hall-link" href="{}">{}{}{}</a>"#,
            c::HALL.href,
            icon("museum", ""),
            text(c::HALL.text),
            icon("north-east", "")
        )
    } else {
        String::new()
    };
    format!(
        r#"<header class="site-header"><nav class="site-nav"{label}>
          <div class="site-nav__bar container">
            <div class="site-nav__start"><a class="site-nav__brand"{brand} aria-label="{name}"><svg width="54" height="42" viewBox="0 0 54 42" aria-hidden="true">
              <path fill="currentColor" fill-rule="evenodd" d="M0 36 13 6h8l13 30h-9l-2-6H11l-2 6zm13-12h8l-4-11z"/>
              <path fill="currentColor" d="M25 6h16c17 0 17 22 0 22h-7l-3-7h10c6 0 6-8 0-8H28z"/>
            </svg></a>
            <button type="button" class="motion-switch" aria-label="Pause motion" title="Pause motion" hidden data-js-only>
              <svg width="24" height="24" viewBox="0 0 24 24" aria-hidden="true" fill="currentColor">
                <circle cx="12" cy="12" r="10.5" fill="none" stroke="currentColor" stroke-width="1.5"/>
                <path d="M8 7.5h2.6v9H8zM13.4 7.5H16v9h-2.6z"/><path d="M9 6.5l9 5.5-9 5.5z"/>
              </svg>
            </button></div>
            <div class="site-nav__links">{links}</div>
            {menu}{hall}
          </div>
          <div class="rail-progress" aria-hidden="true"><div>{rail}</div></div>
          <div class="site-nav__sheet" id="nav-sheet" hidden><div class="container">{links}{sheet_resume}</div></div>
        </nav></header>"#,
        label = attr("aria-label", c::NAV_LABEL),
        brand = attr("href", c::NAV_NAME_HREF),
        name = text(c::SITE.name),
        links = nav_links(),
        rail = include_str!("../web/art/rail.svg"),
        sheet_resume = resume_button("primary", c::RESUME.label),
    )
}

fn footer() -> String {
    format!(
        "<footer class=\"site-footer container seam\"><div class=\"site-footer__row small\"><p>{}, {}</p><p><a{}>{}</a></p><p>{}</p></div></footer>",
        text(c::SITE.name),
        c::SITE.year,
        attr("href", c::FOOTER_SITE_FLOW.href),
        text(c::FOOTER_SITE_FLOW.text),
        text(c::FOOTER_PRIVACY)
    )
}

fn not_found() -> String {
    format!(
        "<div class=\"container not-found\"><h1>{}</h1><p class=\"lead\">{}</p><div class=\"not-found__actions\">{}<a{}>{}</a></div></div>",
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
    out.push_str(include_str!("../web/art/plates.svg"));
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
    let resume = resume_button("secondary", c::RESUME_HERO_LABEL);
    let profile = |label: &str, href: &str| {
        format!(r#"<a{} rel="me noopener">{}{}</a>"#, attr("href", href), text(label), icon("north-east", ""))
    };
    let mut profiles = profile(c::GITHUB.text, c::GITHUB.href);
    if !options.linkedin_url.is_empty() {
        profiles.push_str(&profile(c::LINKEDIN_TEXT, options.linkedin_url));
    }
    format!(
        r##"<section class="hero" id="top" aria-labelledby="site-heading">
          {city}
          <div class="flight" aria-hidden="true"><div hidden></div></div>
          <div class="hero__identity container">
            <div class="introduction">
              <p class="hero__location">{pin}{location}<time data-charlotte-time hidden></time></p>
              <h1 class="home-title" id="site-heading">{name}</h1>
              <p class="print-only">{print}</p>
              <p class="hero__role">{role}</p>
              <div class="hero__actions">
                <a class="button button--primary explore" href="#background">{explore}{down}</a>{resume}
              </div>
            </div>
            <div class="hero__profiles"><a href="{email}">{mail}{email_label}</a>{profiles}</div>
            <div class="city-view">
              <button class="call-swifts" type="button" data-js-only hidden>
                <svg viewBox="0 0 28 22" width="24" height="20" fill="currentColor" aria-hidden="true">
                  <path d="M0 6q9-1 14 5 4-7 14-7-9 3-14 14Q10 10 0 6Z"/>
                </svg><span>Call the swifts</span>
              </button>
              <button class="light-switch" type="button" data-js-only hidden>
                <svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true" stroke="currentColor" stroke-width="1.8" fill="none" stroke-linecap="round">
                  <path class="moon" d="M20 14a9 9 0 0 1-11-11 9.1 9.1 0 1 0 11 11Z"/>
                  <g class="day"><circle cx="12" cy="12" r="5"/><path d="M12 2v2m0 16v2M2 12h2m16 0h2M5 5l1.5 1.5m11 11L19 19M5 19l1.5-1.5m11-11L19 5"/></g>
                </svg><span>Night view</span>
              </button>
              <button type="button" class="guide-switch" aria-expanded="false" aria-controls="landmarks" hidden data-js-only>{pin}<span>Landmarks</span></button>
            </div>
          </div>
          <div id="landmarks" class="landmarks" role="group" aria-label="Uptown Charlotte landmarks" hidden>
            <button type="button" data-tower-id="tryon-office"><span>550 South Tryon</span></button>
            <button type="button" data-tower-id="wells-office"><span>One Wells Fargo Center</span></button>
            <button type="button" data-tower-id="corporate-center"><span>Bank of America Corporate Center</span></button>
            <button type="button" data-tower-id="truist"><span>Truist Center</span></button>
          </div>
        </section>"##,
        city = include_str!("../web/art/uptown.svg"),
        email = c::SITE.email_href,
        email_label = c::HERO_EMAIL,
        mail = icon("mail", ""),
        name = text(c::SITE.name),
        print = text(&print_contact_line()),
        role = text(c::SITE.role),
        location = text(c::SITE.location),
        explore = c::EXPLORE,
        down = icon("down", ""),
        pin = icon("pin", ""),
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
        "<section class=\"record\" id=\"record\"{}><div class=\"record__timeline\" data-record-timeline{}><div class=\"record__timeline-heading record__grid\"><h2 class=\"label\">{}</h2><div class=\"record__years record__track small\" aria-hidden=\"true\">",
        attr("aria-label", c::RECORD_LABEL),
        attr("data-toolbar-label", c::RECORD_TIMELINE),
        text(c::RECORD_TIMELINE)
    ));
    let columns: Vec<String> = (0..c::RECORD_YEARS.len()).map(|index| format!("m-s-{}", index * 12 + 1)).collect();
    for (year, column) in c::RECORD_YEARS.iter().zip(&columns) {
        out.push_str(&format!("<span class=\"{column}\">{year}</span>"));
    }
    out.push_str("</div></div>");
    for (index, row) in c::ROWS.iter().enumerate() {
        if index > 0 && row.group != c::ROWS[index - 1].group {
            out.push_str("<hr class=\"record__separator\" aria-hidden=\"true\">");
        }
        let start = track_month(row.start);
        let end = track_month(row.end.unwrap_or(build_month));
        let uses: Vec<&str> = c::SKILLS.iter().filter(|skill| skill.uses(row.id)).map(|skill| skill.id).collect();
        out.push_str(&format!(
            "<div class=\"record__row record__grid\"{}{}{}><div class=\"record__identity\"><span class=\"label\">{}</span><span class=\"small\">{}</span></div><span class=\"record__dates small\"><span aria-hidden=\"true\">{}</span><span class=\"visually-hidden\">{}</span></span><span class=\"record__track\" aria-hidden=\"true\">",
            attr("data-row", row.id),
            attr("data-uses", &uses.join(" ")),
            attr("data-caption", &caption_json(&c::row_caption(row))),
            text(row.name),
            text(row.title),
            text(row.dates_text),
            text(row.dates_spoken)
        ));
        for column in &columns {
            out.push_str(&format!("<span class=\"record__january {column}\"></span>"));
        }
        if end >= start {
            out.push_str(&format!(
                "<span class=\"record__bar m-s-{start} m-e-{end} pu-{}\"></span>",
                row.power_up_order
            ));
        }
        out.push_str("</span></div>");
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
        r##"<section class="container section" id="work" aria-labelledby="work-heading">
            <header class="spread" id="background"><h2 id="work-heading" tabindex="-1">{}</h2><p class="lead">{}</p></header>
            <div class="work__layout">
              <div class="work__plate"><h3>{}</h3>{}</div>
              <div class="work__brief-panels">"##,
        text(c::HEADING_WORK),
        text(c::WORK_INTRO),
        text(c::row("wells-fargo").name),
        include_str!("../web/art/district.svg"),
    );
    for panel in &c::WORK_PANELS {
        out.push_str(&format!(
            r#"<article class="seam brief-panel" id="{id}" aria-labelledby="{id}-heading">
                <h3 id="{id}-heading" tabindex="-1">{}</h3><p>{}</p><p class="outcome">{}</p>
            </article>"#,
            text(panel.title),
            text(&panel.problem.join(" ")),
            text(panel.outcome),
            id = panel.id
        ));
    }
    out.push_str(&format!(
        r#"</div></div><p class="work__disclaimer small">{}</p></section>"#,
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
        Model::Sync => c::SYNC.statements,
        Model::Reconciler => c::RECONCILER.statements,
    }
}

fn figure(model: Model, prefix: &str, labelled_by: &str) -> String {
    match model {
        Model::Sync => sync_figure(prefix, labelled_by),
        Model::Reconciler => reconciler_figure(prefix, labelled_by),
    }
}

fn projects() -> String {
    let mut out = format!(
        r#"<section class="container section seam" id="projects" aria-labelledby="projects-heading"><header class="spread"><h2 id="projects-heading" tabindex="-1">{}</h2><p class="lead">{}</p></header>"#,
        text(c::HEADING_PROJECTS),
        text(c::PROJECTS_INTRO)
    );
    for project in &c::PROJECTS {
        let heading = format!("{}-heading", project.id);
        out.push_str(&format!(
            r#"<article class="seam model-panel" id="{id}" aria-labelledby="{heading}">
                <header class="project-copy"><h3 id="{heading}" tabindex="-1">{title}</h3><p class="small">{context}</p>
                <p class="lead">{problem}</p></header>
                {figure}
                <div class="project-notes">{shows}<p class="outcome">{outcome}</p><p class="small">{note}</p>
                <a class="model-panel__link"{href}{label}>{link}</a></div></article>"#,
            id = project.id,
            title = text(project.title),
            context = text(project.context),
            problem = text(project.problem),
            figure = figure(project.model, "home", &heading),
            shows = what_it_shows(&statements(project.model), "h4"),
            outcome = text(project.outcome),
            note = text(project.note),
            href = attr("href", project.href),
            label = attr("aria-label", &format!("{}: {}", c::CASE_STUDY_LINK, project.title)),
            link = text(c::CASE_STUDY_LINK),
        ));
    }
    out.push_str("</section>");
    out
}

fn builds() -> String {
    let mut out = format!(
        r#"<section class="container section seam" id="builds" aria-labelledby="builds-heading"><header class="spread"><h2 id="builds-heading" tabindex="-1">{}</h2><p class="lead">{}</p></header><div class="features">"#,
        text(c::HEADING_BUILDS),
        text(c::FEATURE_INTRO)
    );
    for feature in &c::FEATURES {
        let credit = feature
            .credit
            .map(|parts| format!(r#"<p class="credit">{}</p>"#, caption_html(&parts())))
            .unwrap_or_default();
        out.push_str(&format!(
            r##"<article id="{id}" aria-labelledby="{id}-heading">{art}<header><h3 id="{id}-heading" tabindex="-1">{}</h3><p class="label">{}</p></header><p class="lead">{}</p>{credit}</article>"##,
            text(feature.title), text(feature.context), text(feature.body), id = feature.id, art = feature.art
        ));
    }
    out.push_str(&format!(r#"</div><p class="build-intro">{}</p>"#, text(&c::BUILDS_INTRO.join(" "))));
    for build in &c::BUILDS {
        out.push_str(&format!(
            r#"<details class="build" id="{}"><summary><span>{}</span><span>{}</span>"#,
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
        let facts: Vec<(&str, &str)> = [(c::BUILD_FACT_STARTED, build.started), (c::BUILD_FACT_TESTS, build.tests)]
            .into_iter()
            .filter_map(|(label, value)| value.map(|value| (label, value)))
            .collect();
        if !facts.is_empty() {
            out.push_str("<dl>");
            for (label, value) in facts {
                out.push_str(&format!("<dt>{}</dt><dd>{}</dd>", text(label), text(value)));
            }
            out.push_str("</dl>");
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
    out.push_str(&format!("<p class=\"small\">{}</p>", text(&c::notes_line())));
    out.push_str("</section>");
    out
}

fn site_flow() -> String {
    let id = "how-this-site-was-made";
    let mut out = format!(
        "<section class=\"site-flow container section seam\" id=\"process\"><h2 id=\"{id}\" tabindex=\"-1\">{}</h2><p class=\"lead\">{}</p><figure aria-labelledby=\"{id}\"><div class=\"flow-diagram\"><ol{} role=\"list\">",
        text(c::SITE_FLOW_TITLE),
        text(c::SITE_FLOW_LEAD),
        attr("aria-label", c::SITE_FLOW_STAGES_LABEL)
    );
    for (name, role) in c::SITE_FLOW_STAGES {
        out.push_str(&format!("<li class=\"model-tile\"><b>{}</b><small>{}</small></li>", text(name), text(role)));
    }
    out.push_str(&format!(
        "</ol></div><figcaption class=\"measure\">{}</figcaption></figure><dl class=\"small\">",
        text(c::SITE_FLOW_CAPTION)
    ));
    for (label, value) in c::SITE_FACTS {
        out.push_str(&format!("<div><dt>{}</dt><dd>{}</dd></div>", text(label), text(value)));
    }
    out.push_str("</dl>");
    if !c::SITE_SOURCE_URL.is_empty() {
        out.push_str(&format!(
            "<a{}{} rel=\"noopener\">{}</a>",
            attr("href", c::SITE_SOURCE_URL),
            attr("aria-label", &c::source_aria_label(c::SITE_FLOW_TITLE)),
            text(c::SOURCE_TEXT)
        ));
    }
    out.push_str("</section>");
    out
}

fn experience(build_month: &str) -> String {
    let mut out = format!(
        "<section class=\"container section seam\" id=\"experience\" aria-labelledby=\"experience-heading\"><header class=\"spread\"><h2 id=\"experience-heading\" tabindex=\"-1\">{}</h2><p class=\"lead\">{}</p></header><div class=\"line\">",
        text(c::HEADING_EXPERIENCE),
        text(c::SITE.summary)
    );
    for role in &c::EXPERIENCE {
        let row = c::row(role.row);
        out.push_str(&format!(
            "<article class=\"history-entry\" data-scene=\"\" id=\"{id}\" aria-labelledby=\"{id}-heading\"><div class=\"history-entry__heading\"><h3 id=\"{id}-heading\" tabindex=\"-1\">{}</h3><p class=\"label\">{}</p><p class=\"small\">{}</p></div><ul class=\"history-entry__body history-entry__list\" role=\"list\">",
            text(row.name),
            text(row.title),
            text(row.dates_text),
            id = row.id
        ));
        for bullet in role.bullets {
            out.push_str(&format!("<li class=\"measure\">{}</li>", text(bullet)));
        }
        out.push_str("</ul></article>");
    }
    out.push_str(&format!(
        r#"</div><details class="skills seam"><summary>{}</summary>{}</details>"#,
        text(c::INTRO_HEADING),
        record(build_month)
    ));
    out.push_str("</section>");
    out
}

fn education() -> String {
    let mut out = format!(
        "<section class=\"container section seam\" id=\"education\" aria-labelledby=\"education-heading\"><h2 id=\"education-heading\" tabindex=\"-1\">{}</h2>",
        text(c::HEADING_EDUCATION)
    );
    for school in c::schools() {
        out.push_str(&format!(
            "<article class=\"history-entry\" data-scene=\"\"><div class=\"history-entry__heading\"><h3>{}</h3><p class=\"label\">{}</p>",
            text(school.name),
            text(school.title)
        ));
        if let Some(dates) = school.dates {
            out.push_str(&format!("<p class=\"small\">{}</p>", text(dates)));
        }
        out.push_str(&format!("</div><p class=\"history-entry__body\">{}</p></article>", text(school.body)));
    }
    out.push_str("</section>");
    out
}

fn contact(linkedin_url: &str) -> String {
    let mut out = format!(
        "<section class=\"section\" id=\"contact\" aria-labelledby=\"contact-heading\">{}<div class=\"container\"><header><h2 id=\"contact-heading\" tabindex=\"-1\">{}</h2><p class=\"contact__location lead\">{}</p></header><ul class=\"contact__rows\" role=\"list\">",
        include_str!("../web/art/train.svg"),
        text(c::HEADING_CONTACT),
        text(c::SITE.location)
    );
    // Email, with its copy action.
    out.push_str(&format!(
        "<li class=\"contact-row\" data-copy-row=\"email\"><span class=\"contact-row__label label\">Email</span><a class=\"contact-row__value lead\"{}{}>{}</a>",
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

fn readout(name: &str, label: &str, value: u32, unit: &str) -> String {
    format!(
        "<div class=\"readout\" data-readout=\"{name}\" data-fault=\"false\"><span class=\"small readout__label\">{}</span><span class=\"readout-number readout__number\">{}<span data-readout-value>{value}</span>{unit}</span></div>",
        text(label),
        icon("cross", "")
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

fn sync_figure(prefix: &str, labelled_by: &str) -> String {
    let instance = format!("{prefix}-sync");
    let loading = format!("{instance}-loading");
    let copy = &c::SYNC;
    let device_name = |device: &str| if device == "phone" { copy.phone } else { copy.laptop };
    let disabled: [(&str, &str); 2] = [("aria-disabled", "true"), ("aria-describedby", &loading)];

    let controls = format!(
        "{}<span id=\"{instance}-full-reason\" data-sync-full-reason hidden>{}</span>",
        button(
            Button {
                class: "sync__reset",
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
            &text(c::MODEL_RESET)
        ),
        text(copy.full)
    );

    let mut diagram = String::from("<div data-scene=\"\" class=\"sync__diagram\"><div class=\"sync__compare\">");
    for device in ["phone", "laptop"] {
        diagram.push_str(&readout(device, &format!("{} streak", device_name(device)), c::SYNC_INITIAL_STREAK, ""));
    }
    diagram.push_str("</div>");
    for (index, column) in ["phone", "server", "laptop"].iter().enumerate() {
        let is_device = *column != "server";
        let label_id = format!("{instance}-{column}-label");
        if is_device {
            diagram.push_str(&format!("<div class=\"sync__column\" data-sync-column=\"{column}\" role=\"group\" aria-labelledby=\"{label_id}\">"));
            let online = switch(
                copy.online,
                true,
                &format!("{} online", device_name(column)),
                &[
                    disabled[0],
                    disabled[1],
                    ("data-sync-online", "true"),
                    ("data-model-control", "true"),
                    ("data-js-only", "true"),
                ],
            );
            diagram.push_str(&tile(
                device_name(column),
                column,
                None,
                Some(&label_id),
                false,
                &format!(
                    "<span class=\"sync__badge small\" data-sync-badge hidden>{}</span>{online}",
                    text(copy.replayed)
                ),
            ));
            diagram.push_str(&readout(column, copy.streak, c::SYNC_INITIAL_STREAK, ""));
            diagram.push_str("<div class=\"sync__actions\">");
            for (event, label) in [("solve", copy.solve), ("miss", copy.miss)] {
                diagram.push_str(&button(
                    Button {
                        attrs: &[
                            ("data-sync-event", event),
                            ("data-model-control", "true"),
                            ("data-js-only", "true"),
                            disabled[0],
                            disabled[1],
                        ],
                        ..Default::default()
                    },
                    &text(label),
                ));
            }
            diagram.push_str("</div>");
        } else {
            diagram
                .push_str(&format!("<div class=\"sync__column\" data-sync-column=\"{column}\" aria-hidden=\"true\">"));
            diagram.push_str(&tile(copy.server, column, None, Some(&label_id), false, ""));
        }
        diagram.push_str(&format!(
            "<div class=\"sync__window\" aria-hidden=\"true\"><div class=\"model-window\" data-window=\"{}\" data-in-use=\"true\"><div class=\"model-window__header label\"><span>{}</span><span data-window-count>{}</span></div><div class=\"model-window__body\" data-window-body>",
            index + 1,
            text(copy.log),
            c::SYNC_INITIAL_EVENTS.len()
        ));
        for (time, kind, device, sequence) in c::SYNC_INITIAL_EVENTS {
            let marker =
                if is_device { lamp("on", true) } else { format!("<span data-sync-sequence>{sequence}</span>") };
            diagram.push_str(&format!(
                "<div class=\"sync__row data\" data-sync-row=\"{time}\" data-origin=\"{device}\"><div class=\"sync__row-content\">{marker}<span data-sync-time>t{time}</span><span data-sync-type>{kind}</span><span data-sync-origin>{}</span></div></div>",
                text(device_name(device))
            ));
        }
        diagram.push_str("</div></div></div></div>");
        if *column != "laptop" {
            let route = if *column == "phone" { "phone" } else { "laptop" };
            diagram.push_str(&format!(
                "<div class=\"sync__route\" data-sync-route=\"{route}\" aria-hidden=\"true\"><svg class=\"sync__wire\" viewBox=\"0 0 64 5\" preserveAspectRatio=\"none\" focusable=\"false\"><path d=\"M0 2.5H64\" vector-effect=\"non-scaling-stroke\" data-sync-path></path></svg><svg class=\"sync__break\" viewBox=\"0 0 16 12\" focusable=\"false\"><path d=\"M0 0V12M16 0V12\"></path></svg><span class=\"sync__offline small\">{}</span></div>",
                text(copy.offline)
            ));
        }
    }
    diagram.push_str("</div>");
    model_figure("sync", &instance, labelled_by, copy.task, copy.caption, &controls, &diagram)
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
            r##"<g transform="translate({} 374)" data-rack="{worker}" data-state="{status}"><use href="#chassis"/>"##,
            150 + index * 300
        ));
        for slot in 0..c::RECON_SLOTS {
            let occupied = if slot < sessions { " data-occupied" } else { "" };
            racks.push_str(&format!(
                r##"<g transform="translate(0 -{})" data-recon-slot{occupied}><use href="#bay"/><use class="session" href="#session"/></g>"##,
                22 + slot * 13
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

fn case_study(project: &Project) -> String {
    let heading = "case-study-title";
    let mut out = format!(
        "<article class=\"case-study container\" aria-labelledby=\"{heading}\"><a class=\"case-study__back label\"{}>{}</a><h1 id=\"{heading}\">{}</h1><p class=\"case-study__context lead\">{}</p><dl class=\"facts-strip\">",
        attr("href", c::CASE_STUDY_BACK.href),
        text(c::CASE_STUDY_BACK.text),
        text(project.title),
        text(project.page_context)
    );
    for (label, value) in c::FACT_LABELS.iter().zip([project.role, project.stack, project.outcome]) {
        out.push_str(&format!("<div><dt class=\"small\">{}</dt><dd>{}</dd></div>", text(label), text(value)));
    }
    out.push_str("</dl>");
    out.push_str(&format!(
        "<section class=\"case-study__model\" id=\"model\" aria-labelledby=\"{heading}\" tabindex=\"-1\">{}{}</section>",
        figure(project.model, "cs", heading),
        what_it_shows(&statements(project.model), "h2")
    ));
    for section in project.sections {
        out.push_str(&format!(
            "<section class=\"case-study__section page-grid\" id=\"{id}\" aria-labelledby=\"{id}-heading\"><h2 class=\"panel-title\" id=\"{id}-heading\" tabindex=\"-1\">{}</h2><div class=\"case-study__copy measure\">",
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
    out.push_str("<div class=\"pager seam\">");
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
    out.push_str("</div></article>");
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
