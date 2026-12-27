//! Content, metadata and rendering tests (ported from the site's original unit tests).

use adipatel_me::checks::{resume_html_text, transform_resume_html};
use adipatel_me::content::{self as c, Group, Part, Use};
use adipatel_me::render::{self, Assets, Options, Page};

const LINKEDIN: &str = "https://www.linkedin.com/in/095-Adi-Patel";
const GITHUB: &str = "https://github.com/AdiPatel095";

fn root() -> std::path::PathBuf {
    std::path::PathBuf::from(env!("CARGO_MANIFEST_DIR"))
}

fn assets() -> Assets {
    Assets {
        display_font: "/_assets/host-grotesk.x.woff2".into(),
        body_font: "/_assets/dm-sans.x.woff2".into(),
        styles: ["base", "figure", "home", "sections", "case-study"]
            .iter()
            .map(|n| (n.to_string(), format!("/_assets/{n}.css")))
            .collect(),
        boot_script: "/_assets/js/boot.js".into(),
    }
}

fn page(page: &Page, linkedin: &str) -> String {
    render::render_page(page, &assets(), &Options { build_month: "2026-11", linkedin_url: linkedin })
}

fn caption_text(parts: &[Part]) -> (String, (&'static str, &'static str)) {
    let mut text = String::new();
    let mut link = ("", "");
    for part in parts {
        match part {
            Part::Text(value) => text.push_str(value),
            Part::Link { text, href } => link = (text, href),
        }
    }
    (text, link)
}

#[test]
fn timeline_order_and_dates() {
    let ids: Vec<&str> = c::ROWS.iter().map(|row| row.id).collect();
    assert_eq!(
        ids,
        ["wells-fargo", "dominos-backend", "bootcamp", "dominos-support", "treno", "citadel-ops", "builds"]
    );
    let treno = c::row("treno");
    assert_eq!(
        (treno.start, treno.end, treno.dates_text, treno.dates_spoken),
        ("2026-12", None, "Dec 2026 to now", "December 2026 to now")
    );
    let builds = c::row("builds");
    assert!(builds.group == Group::Projects);
    assert_eq!(
        (builds.title, builds.start, builds.dates_text),
        ("Six personal projects", "2026-07", "Jul 2026 to now")
    );
}

#[test]
fn record_powers_up_in_start_date_order() {
    let mut rows: Vec<&c::Row> = c::ROWS.iter().collect();
    rows.sort_by_key(|row| row.power_up_order);
    let ids: Vec<&str> = rows.iter().map(|row| row.id).collect();
    assert_eq!(
        ids,
        ["dominos-support", "bootcamp", "dominos-backend", "citadel-ops", "wells-fargo", "builds", "treno"]
    );
    let orders: Vec<u32> = rows.iter().map(|row| row.power_up_order).collect();
    assert_eq!(orders, [1, 2, 3, 4, 5, 6, 7]);
}

#[test]
fn builds_column_has_the_verified_skills() {
    let cells: Vec<&c::Skill> = c::SKILLS.iter().filter(|skill| skill.uses("builds")).collect();
    let ids: Vec<&str> = cells.iter().map(|skill| skill.id).collect();
    assert_eq!(
        ids,
        [
            "go",
            "typescript",
            "javascript",
            "python",
            "sql",
            "rust",
            "node-js",
            "react",
            "sqlite",
            "instruction-design",
            "verification-guardrails",
            "multi-model-review",
            "mcp",
            "oauth-pkce"
        ]
    );
    assert!(
        cells.iter().all(|skill| skill.used_in.iter().any(|(row, used)| *row == "builds" && *used == Use::Verified))
    );
}

#[test]
fn row_captions_and_skill_counts() {
    let cases = [
        (
            "wells-fargo",
            9,
            "Wells Fargo, Software Engineer III (Full-Stack). Mar 2026 to now. 9 skills.",
            ("See the role", "#wells-fargo"),
        ),
        (
            "dominos-backend",
            6,
            "Domino's, Backend Developer. Apr 2025 to Feb 2026. 6 skills.",
            ("See the role", "#dominos-backend"),
        ),
        (
            "bootcamp",
            6,
            "UNC Charlotte, Coding Bootcamp. Dec 2024 to Mar 2025. 6 skills.",
            ("See education", "#bootcamp"),
        ),
        (
            "dominos-support",
            0,
            "Domino's, Support Technician (Tier 1/2). Mar 2024 to Dec 2024. Support work, before the engineering roles.",
            ("See the role", "#dominos-support"),
        ),
        ("treno", 5, "Treno, project. Dec 2026 to now. 5 skills.", ("See the project", "#treno")),
        ("citadel-ops", 22, "Citadel Ops, project. Nov 2025 to now. 22 skills.", ("See the project", "#citadel-ops")),
        ("builds", 14, "Builds, six personal projects. Jul 2026 to now. 14 skills.", ("See the builds", "#builds")),
    ];
    for (id, count, text, link) in cases {
        assert_eq!(c::SKILLS.iter().filter(|skill| skill.uses(id)).count(), count, "{id}");
        assert_eq!(caption_text(&c::row_caption(c::row(id))), (format!("{text} "), link), "{id}");
    }
}

#[test]
fn skill_captions() {
    for (name, expected) in [
        ("Java", "Java: used at Wells Fargo."),
        ("Go", "Go: used at Domino's, Citadel Ops and Builds."),
        ("TypeScript", "TypeScript: used at UNC Charlotte, Treno, Citadel Ops and Builds."),
        ("REST", "REST: used at Wells Fargo, Domino's and Citadel Ops."),
        ("Rust", "Rust: used at Treno and Builds."),
        ("Gin", "Gin: used at Domino's and Citadel Ops."),
        ("Python", "Python: used at Builds."),
        ("Kotlin", "Kotlin: used outside the roles shown here."),
        ("React Native", "React Native: used outside the roles shown here."),
    ] {
        let skill = c::SKILLS.iter().find(|skill| skill.name == name).unwrap();
        assert_eq!(c::skill_caption(skill), expected);
    }
}

#[test]
fn vcard_bytes_with_and_without_linkedin() {
    for linkedin in [LINKEDIN, ""] {
        let mut lines = vec![
            "BEGIN:VCARD",
            "VERSION:3.0",
            "N:Patel;Adi;;;",
            "FN:Adi Patel",
            "TITLE:Software Engineer",
            "EMAIL;TYPE=INTERNET:adipatel095@gmail.com",
            "ADR:;;;Charlotte;NC;;US",
            "URL:https://adipatel.me/",
            "URL:https://github.com/AdiPatel095",
        ];
        if !linkedin.is_empty() {
            lines.push("URL:https://www.linkedin.com/in/095-Adi-Patel");
        }
        lines.extend(["END:VCARD", ""]);
        assert_eq!(render::vcard(linkedin), lines.join("\r\n"));
    }
}

#[test]
fn person_json_ld_fields() {
    let knows: Vec<String> = c::SKILLS.iter().map(|skill| format!("\"{}\"", skill.name)).collect();
    assert_eq!(knows.len(), 37);
    for (linkedin, same_as) in [(LINKEDIN, format!("[\"{GITHUB}\",\"{LINKEDIN}\"]")), ("", format!("[\"{GITHUB}\"]"))] {
        let expected = format!(
            "{{\"@context\":\"https://schema.org\",\"@type\":\"Person\",\"name\":\"Adi Patel\",\"jobTitle\":\"Software Engineer\",\"url\":\"https://adipatel.me/\",\"email\":\"adipatel095@gmail.com\",\"address\":{{\"@type\":\"PostalAddress\",\"addressLocality\":\"Charlotte\",\"addressRegion\":\"NC\",\"addressCountry\":\"US\"}},\"sameAs\":{same_as},\"alumniOf\":[{{\"@type\":\"EducationalOrganization\",\"name\":\"University of North Carolina at Charlotte\"}},{{\"@type\":\"EducationalOrganization\",\"name\":\"Central Piedmont Community College\"}}],\"knowsAbout\":[{}]}}",
            knows.join(",")
        );
        assert_eq!(render::person_json_ld(linkedin), expected);
        let home = page(&Page::Home, linkedin);
        assert!(home.contains(&format!("<script type=\"application/ld+json\">{expected}</script>")));
    }
}

#[test]
fn page_metadata() {
    let cases = [
        (Page::Home, "Adi Patel, full-stack engineer", "/", "profile", false),
        (Page::NotFound, "Page not found - Adi Patel", "/404.html", "article", true),
        (
            Page::CaseStudy(c::project("treno")),
            "Treno, a 14-app suite for teams and AI agents - Adi Patel",
            "/projects/treno/",
            "article",
            false,
        ),
        (
            Page::CaseStudy(c::project("citadel-ops")),
            "Citadel Ops, a game automation platform - Adi Patel",
            "/projects/citadel-ops/",
            "article",
            false,
        ),
    ];
    for (key, title, path, og_type, noindex) in cases {
        let meta = render::page_meta(&key);
        assert_eq!(meta.title, title);
        assert_eq!(meta.canonical, format!("https://adipatel.me{path}"));
        assert_eq!((meta.og_type, meta.noindex), (og_type, noindex));
        let html = page(&key, LINKEDIN);
        assert_eq!(html.contains("<meta name=\"robots\" content=\"noindex\">"), noindex);
        assert!(html.contains(&format!("<link rel=\"canonical\" href=\"https://adipatel.me{path}\">")));
    }
}

#[test]
fn sitemap_lists_the_public_pages_in_order() {
    assert_eq!(
        render::sitemap_urls(),
        ["https://adipatel.me/", "https://adipatel.me/projects/treno/", "https://adipatel.me/projects/citadel-ops/"]
    );
    assert_eq!(render::robots(), "User-agent: *\nAllow: /\nSitemap: https://adipatel.me/sitemap.xml\n");
}

#[test]
fn an_empty_linkedin_url_leaves_linkedin_out() {
    let home = page(&Page::Home, "");
    assert!(!home.to_lowercase().contains("linkedin"));
    assert!(home.contains(GITHUB));
    let with = page(&Page::Home, LINKEDIN);
    assert_eq!(with.matches(&format!("href=\"{LINKEDIN}\"")).count(), 2, "the hero and Contact link to LinkedIn");
    assert!(with.contains(">linkedin.com/in/095-Adi-Patel<"));
}

#[test]
fn no_phone_number_is_published() {
    let home = page(&Page::Home, LINKEDIN);
    for forbidden in ["tel:", "Mobile", "TEL;"] {
        assert!(!home.contains(forbidden), "{forbidden}");
        assert!(!render::vcard(LINKEDIN).contains(forbidden), "{forbidden}");
    }
    assert!(!render::person_json_ld(LINKEDIN).contains("telephone"));
    assert_eq!(
        render::print_contact_line(),
        "Charlotte, NC, adipatel095@gmail.com, adipatel.me, github.com/AdiPatel095"
    );
}

#[test]
fn hiring_overview_is_readable_before_the_interactive_work() {
    let home = page(&Page::Home, LINKEDIN);
    let hero = &home[home.find("id=\"top\"").unwrap()..home.find("id=\"work\"").unwrap()];
    for text in ["Full-stack engineer", "Wells Fargo", "AI coding workflow", "multiple teams", c::RESUME.href] {
        assert!(hero.contains(text), "missing {text} in the opening");
    }
    let overview = &home[home.find("id=\"work\"").unwrap()..home.find("class=\"routing container\"").unwrap()];
    for item in c::highlights() {
        assert!(overview.contains(&format!("href=\"{}\"", item.href)));
        assert!(overview.contains(&adipatel_me::html::text(item.title)));
        assert!(overview.contains(item.stack));
        assert!(overview.contains(&format!("<strong>{}</strong>", item.result)));
    }
    for phrase in ["about 80%", "thousands of franchise locations", "5 to 60 runtimes per cell", "automated tests"] {
        assert!(overview.contains(phrase), "missing {phrase} in the work overview");
    }
    assert!(!overview.contains("data-js-only"));
    assert!(!overview.contains("<details"));
}

#[test]
fn current_projects_and_pipeline_have_visible_stages_and_matching_routes() {
    let home = page(&Page::Home, LINKEDIN);
    let treno = page(&Page::CaseStudy(c::project("treno")), LINKEDIN);
    let citadel = page(&Page::CaseStudy(c::project("citadel-ops")), LINKEDIN);
    let resume = std::fs::read_to_string(root().join("resume/resume-web.html")).unwrap();
    for source in [&home, &treno, &citadel, &resume] {
        assert!(!source.contains("/projects/sel/") && !source.contains("SEL"));
        assert!(!source.contains("30 sessions per worker"));
    }
    for source in [&home, &resume, &citadel] {
        assert!(source.contains("60 runtimes per cell"));
    }
    for group in c::MORE_PROJECTS {
        let section = home.split_once(&format!("id=\"{}\"", group.id)).unwrap().1.split_once("</details>").unwrap().0;
        for (name, stage, _) in group.items {
            assert!(section.contains(name) && section.contains(stage), "missing {name} or {stage}");
        }
    }
    for name in [
        "Cadence", "Vault", "Folio", "Accord", "Relay", "Courier", "Tally", "Stage", "Easel", "Tempo", "Chroma",
        "Glyph", "Imprint", "Spool",
    ] {
        assert!(treno.contains(name), "missing {name}");
    }
    let directory = treno.split_once("id=\"suite\"").unwrap().1.split_once("</section>").unwrap().0;
    assert_eq!(directory.matches("<dt>").count(), 14);
    for (app, _) in c::TRENO_LAUNCH {
        assert!(directory.contains(&format!("<dt>{app}</dt>")));
    }
    for source in [&home, &resume, &treno] {
        assert!(source.contains("14-app suite") && source.contains("AI agents"));
    }
    assert!(treno.contains("working Cadence project board") && treno.contains("other eight apps are on the roadmap"));
    assert!(treno.find("id=\"suite\"").unwrap() < treno.find("id=\"progress\"").unwrap());
}

#[test]
fn work_samples_show_titles_problems_and_outcomes_only() {
    let home = page(&Page::Home, LINKEDIN);
    let work = &home[home.find("id=\"work\"").unwrap()..home.find("id=\"projects\"").unwrap()];
    assert!(!work.contains("<figure"));
    assert!(!work.contains("/work/"));
    assert!(!work.contains("Read the case study"));
    assert_eq!(work.matches("class=\"brief-panel\" data-beat").count(), 4);
    assert!(work.contains(c::WORK_INTRO));
    assert!(work.contains(c::WORK_DISCLAIMER));
    assert!(!home.contains("href=\"/work/"));
}

#[test]
fn pager_runs_from_treno_to_citadel_ops() {
    let treno = page(&Page::CaseStudy(c::project("treno")), LINKEDIN);
    assert!(!treno.contains("pager__previous"));
    assert!(treno.contains("<a class=\"pager__next lead\" href=\"/projects/citadel-ops/\">Next: Citadel Ops</a>"));
    let citadel = page(&Page::CaseStudy(c::project("citadel-ops")), LINKEDIN);
    assert!(citadel.contains("<a class=\"pager__previous lead\" href=\"/projects/treno/\">Previous: Treno</a>"));
    assert!(citadel.contains("<a class=\"pager__next lead\" href=\"/\">Back to the portfolio</a>"));
}

#[test]
fn record_dials_end_at_the_build_month() {
    let november = render::render_page(&Page::Home, &assets(), &Options { build_month: "2026-11", linkedin_url: "" });
    assert!(november.contains(r#"stroke-dasharray="9 36" stroke-dashoffset="-26""#));
    let december = render::render_page(&Page::Home, &assets(), &Options { build_month: "2026-12", linkedin_url: "" });
    assert!(december.contains(r#"stroke-dasharray="10 36" stroke-dashoffset="-26""#));
    assert_eq!(render::track_month("2024-01"), 1);
    assert_eq!(render::track_month("2026-12"), 36);
}

#[test]
fn builds_order_wording_and_excerpts() {
    let names: Vec<&str> = c::BUILDS.iter().map(|build| build.name).collect();
    assert_eq!(names, ["Ledger", "Session Atlas", "BRW", "Agent skills"]);
    let labels: Vec<[String; 5]> = c::BUILDS
        .iter()
        .map(|build| {
            let e = &build.excerpt;
            [
                c::excerpt_summary(e.caption),
                e.path.into(),
                e.language.into(),
                c::excerpt_region_label(e.path),
                c::excerpt_note(e.first_line, e.last_line),
            ]
        })
        .collect();
    assert_eq!(
        labels[0],
        [
            "Code: validate every change, then apply",
            "server/src/lea.ts",
            "TypeScript",
            "Code from server/src/lea.ts",
            "Lines 260 to 276, as of Nov 21, 2026."
        ]
    );
    assert_eq!(
        labels[3],
        [
            "Code: two edits are a conflict",
            "tools/skills_sync.py",
            "Python",
            "Code from tools/skills_sync.py",
            "Lines 409 to 425, as of Nov 21, 2026."
        ]
    );
    for build in &c::BUILDS {
        let text = build.excerpt.text;
        let lines = text.split('\n').count() - usize::from(text.ends_with('\n'));
        assert!(lines <= 20, "{}", build.id);
        assert_eq!(lines as u32, build.excerpt.last_line - build.excerpt.first_line + 1, "{}", build.id);
    }
    assert!(c::validate_builds().is_ok());
}

#[test]
fn builds_notes_and_source_urls() {
    let measured = "Code excerpts are snapshots from Nov 21, 2026.";
    assert_eq!(c::notes_line_for(0, 4), format!("{measured} The repositories are private for now."));
    assert_eq!(c::notes_line_for(1, 4), format!("{measured} The other repositories are private for now."));
    assert_eq!(c::notes_line_for(4, 4), measured);
    for url in ["", "https://github.com/AdiPatel095/ledger", "https://github.com/AdiPatel095/agent-skills/"] {
        assert!(c::validate_source_url(url).is_ok(), "{url}");
    }
    for url in [
        "https://github.com/someone/x",
        "http://github.com/AdiPatel095/x",
        "https://github.com/AdiPatel095/",
        "https://github.com/AdiPatel095/../x",
        "https://github.com/AdiPatel095/x?tab=readme",
        "https://github.com/AdiPatel095/x#readme",
        "https://github.com/AdiPatel095/x/blob/main/README.md",
    ] {
        assert!(c::validate_source_url(url).unwrap_err().contains("Builds source URLs"), "{url}");
    }
}

#[test]
fn threadpilot_credits_the_original_project_and_contributors() {
    let home = page(&Page::Home, LINKEDIN);
    let feature = home.split_once("id=\"threadpilot\"").unwrap().1.split_once("</article>").unwrap().0;
    assert!(feature.contains("unofficial fork"));
    assert!(feature.contains("T3 Tools, Inc."));
    assert!(feature.contains("https://github.com/pingdotgg/t3code/graphs/contributors"));
    assert!(feature.contains("https://github.com/pingdotgg/t3code\">T3 Code</a>"));
}

#[test]
fn builds_copy_makes_no_speed_claims() {
    let mut copy = c::BUILDS_INTRO.join(" ");
    for build in &c::BUILDS {
        copy.push_str(&format!(
            "{} {} {} {} {}",
            build.context,
            build.what_it_does,
            build.how_its_built.join(" "),
            build.one_idea,
            build.excerpt.caption
        ));
    }
    copy.push_str(c::SITE_FLOW_LEAD);
    copy.push_str(c::SITE_FLOW_CAPTION);
    let lower = copy.to_lowercase();
    for claim in ["hours saved", "hour saved", "times faster", "x faster", "%"] {
        assert!(!lower.contains(claim), "{claim}");
    }
}

#[test]
fn content_omits_gendered_pronouns_and_editorial_markers() {
    let mut sources = vec![std::fs::read_to_string(root().join("src/content.rs")).unwrap()];
    for entry in std::fs::read_dir(root().join("web/excerpts")).unwrap() {
        sources.push(std::fs::read_to_string(entry.unwrap().path()).unwrap());
    }
    for source in &sources {
        // Only string literals are copy; comments and identifiers are not.
        for literal in source.split('"').skip(1).step_by(2) {
            let words: Vec<String> = literal.split(|ch: char| !ch.is_alphanumeric()).map(str::to_lowercase).collect();
            for word in ["he", "him", "his", "himself", "she", "her", "hers", "herself"] {
                assert!(!words.iter().any(|w| w == word), "\"{word}\" in {literal}");
            }
            assert!(!literal.contains("[confirm]") && !literal.contains("[placeholder"));
        }
    }
}

#[test]
fn citadel_confirmed_sentences_make_up_the_decision() {
    let decisions = c::project("citadel-ops").sections.iter().find(|section| section.id == "decisions").unwrap();
    let c::Block::Unordered(items) = &decisions.blocks[0] else { panic!("decisions are a list") };
    assert_eq!(items[0], c::CITADEL_CONFIRMED.join(" "));
}

#[test]
fn model_copy_agrees_with_the_client() {
    let recon = std::fs::read_to_string(root().join("web/ts/models/reconciler/copy.ts")).unwrap();
    let kit = std::fs::read_to_string(root().join("web/ts/kit.ts")).unwrap();
    let quoted =
        |source: &str, value: &str| source.contains(&format!("'{value}'")) || source.contains(&format!("\"{value}\""));
    let r = &c::RECONCILER;
    for value in [
        r.task,
        r.caption,
        r.statements[0],
        r.statements[1],
        r.statements[2],
        r.desired_sessions,
        r.add_session,
        r.remove_session,
        r.hot,
        r.epoch_limit,
        r.surge,
        r.controller_standby,
        r.controller_stalled,
        r.worker_starting,
        r.worker_stopped,
        r.waiting,
        r.refusal,
    ] {
        assert!(quoted(&recon, value), "reconciler copy: {value}");
    }
    assert!(recon.contains("`Stall controller ${controller}`") && recon.contains("`active, epoch ${epoch}`"));
    let rules = std::fs::read_to_string(root().join("web/ts/models/reconciler/rules.ts")).unwrap();
    assert!(rules.contains(&format!("desired: {},", c::RECON_INITIAL_DESIRED)));
    assert!(rules.contains(&format!("const CAPACITY = {};", c::RECON_CAPACITY)));
    assert!(rules.contains(&format!("const BATCH = CAPACITY / {};", c::RECON_SEGMENTS)));
    for value in [c::COPY_LABEL, c::ON, c::OFF] {
        assert!(quoted(&kit, value), "kit copy: {value}");
    }
}

#[test]
fn resume_transform_and_text() {
    let source = std::fs::read_to_string(root().join("resume/resume-web.html")).unwrap();
    let with = transform_resume_html(&source, LINKEDIN).unwrap();
    assert!(with.contains(&format!("<a href=\"{LINKEDIN}\">LinkedIn</a>")));
    let without = transform_resume_html(&source, "").unwrap();
    assert!(!without.to_lowercase().contains("linkedin"));
    let text = resume_html_text(&with);
    assert!(text.starts_with("ADI PATEL Charlotte, NC | adipatel095@gmail.com | LinkedIn | GitHub SUMMARY"), "{text}");
    assert!(!text.contains("868"));
}

#[test]
fn confirm_list_is_current() {
    let generated = adipatel_me::checks::render_confirm_list(&root()).unwrap();
    let committed = std::fs::read_to_string(root().join("docs/specs/confirm-list.md")).unwrap();
    assert_eq!(generated, committed, "Run cargo run --release -- confirm-list --write.");
}
