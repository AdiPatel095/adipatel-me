//! Every fact, sentence and link the pages render. Edit copy here, not in the templates.
//!
//! `confirm()` marks a sentence the owner still has to confirm; `docs/specs/confirm-list.md`
//! is generated from those marks (`cargo run --release -- confirm-list`).

pub const SITE_ORIGIN: &str = "https://adipatel.me";

/// LinkedIn profile. An empty string removes LinkedIn from the hero, Contact, the vCard,
/// the Person JSON-LD and the resume PDF (after `cargo run --release -- assets resume`).
pub const LINKEDIN_URL: &str = "https://www.linkedin.com/in/095-Adi-Patel";

/// Marks copy the owner reviews. It returns the text unchanged.
pub const fn confirm(text: &'static str) -> &'static str {
    text
}

pub struct Site {
    pub first_name: &'static str,
    pub last_name: &'static str,
    pub name: &'static str,
    pub language: &'static str,
    pub job_title: &'static str,
    pub role: &'static str,
    pub city: &'static str,
    pub region: &'static str,
    pub country: &'static str,
    pub location: &'static str,
    pub email: &'static str,
    pub email_href: &'static str,
    pub summary: &'static str,
    pub year: u32,
}

pub const SITE: Site = Site {
    first_name: "Adi",
    last_name: "Patel",
    name: "Adi Patel",
    language: "en",
    job_title: "Software Engineer",
    role: "I design, build and run full-stack products, from a suite for teams and AI agents to cloud platforms.",
    city: "Charlotte",
    region: "NC",
    country: "US",
    location: "Charlotte, NC",
    email: "adipatel095@gmail.com",
    email_href: "mailto:adipatel095@gmail.com",
    summary: "I build production systems in Java and Spring Boot, Go, Rust, TypeScript and SQL. I work with AI coding agents under written instructions and verification, so software ships faster and stays reliable.",
    year: 2026,
};

pub struct Link {
    pub text: &'static str,
    pub href: &'static str,
}

pub const GITHUB: Link = Link { text: "GitHub", href: "https://github.com/AdiPatel095" };
pub const LINKEDIN_TEXT: &str = "LinkedIn";

pub struct Section {
    pub id: &'static str,
    pub text: &'static str,
}

pub const HALL: Link = Link { text: "Historical Hall", href: "/hall" };
pub const INTRO_HEADING: &str = "Skills by role";
pub const EXPLORE: &str = "View highlights";
pub const NAV_LABEL: &str = "Sections";
pub const NAV_SKIP: &str = "Skip to content";
pub const NAV_SKIP_HREF: &str = "#main";
pub const NAV_MENU: &str = "Menu";
pub const NAV_CLOSE: &str = "Close";
pub const NAV_NAME_HREF: &str = "/";
pub const NAV_LINKS: [Section; 5] = [
    Section { id: "work", text: "Work" },
    Section { id: "projects", text: "Projects" },
    Section { id: "builds", text: "Builds" },
    Section { id: "experience", text: "Experience" },
    Section { id: "contact", text: "Contact" },
];

pub const HEADING_WORK: &str = "Work at a glance";
pub const HEADING_PROJECTS: &str = "Projects";
pub const HEADING_BUILDS: &str = "Personal builds";
pub const HEADING_EXPERIENCE: &str = "Experience";
pub const HEADING_EDUCATION: &str = "Education";
pub const HEADING_CONTACT: &str = "Contact";

pub struct Download {
    pub href: &'static str,
    pub filename: &'static str,
    pub label: &'static str,
}

pub const RESUME: Download =
    Download { href: "/adi-patel-resume.pdf", filename: "Adi-Patel-Resume.pdf", label: "Resume" };
pub const RESUME_HERO_LABEL: &str = "Resume";
pub const VCARD: Download = Download { href: "/adi-patel.vcf", filename: "Adi-Patel.vcf", label: "Add to contacts" };

pub const HERO_EMAIL: &str = "Email me";

pub const FOOTER_SITE_FLOW: Link = Link { text: "How this site was made", href: "/#how-this-site-was-made" };
pub const FOOTER_PRIVACY: &str = "No cookies, no trackers, no third-party requests. Static site on Google Cloud Run.";

pub const NOT_FOUND_TITLE: &str = "Nothing at this address";
pub const NOT_FOUND_LEAD: &str = "The page may have moved, or the link was mistyped.";
pub const NOT_FOUND_BACK: Link = Link { text: "Go to the portfolio", href: "/" };

pub const MODEL_RESET: &str = "Reset";
pub const MODEL_READY: &str = "Ready.";
pub const MODEL_WHAT_IT_SHOWS: &str = "What it shows";
pub const MODEL_LOADING: &str = "The model is loading.";
pub const MODEL_NO_JS_NOTE: &str = "This figure becomes a working model when JavaScript is on.";
pub const MODEL_LOAD_FAILURE: &str = "The model didn't load. The figure shows its resting state.";
pub const MODEL_RETRY: &str = "Try again";
pub const ON: &str = "On";
pub const OFF: &str = "Off";

// ---------------------------------------------------------------------------------------------
// Head metadata

pub const THEME_COLOR: &str = "#04070B";
pub const SHARE_IMAGE_WIDTH: u32 = 1200;
pub const SHARE_IMAGE_HEIGHT: u32 = 630;
pub const SHARE_IMAGE_ALT: &str =
    "Adi Patel, software engineer. A glowing particle simulation of the Lorenz attractor.";
pub const TWITTER_CARD: &str = "summary_large_image";
pub const FAVICON: &str = "/favicon.svg";
pub const TOUCH_ICON: &str = "/apple-touch-icon.png";

// ---------------------------------------------------------------------------------------------
// The record: timeline rows and skills

pub const RECORD_LABEL: &str = "Timeline and skills";
pub const RECORD_TIMELINE: &str = "Timeline";
pub const RECORD_SKILLS: &str = "Skills";
pub const RECORD_YEARS: [&str; 3] = ["2024", "2025", "2026"];
/// Open-ended rows end at the build month, which never runs past this one.
pub const LAST_TRACK_MONTH: &str = "2026-12";
pub const DEFAULT_CAPTION: &str = "Select a role or a skill to cross-reference them.";

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Group {
    Jobs,
    Projects,
}

pub struct Row {
    pub id: &'static str,
    pub name: &'static str,
    pub title: &'static str,
    pub dates_text: &'static str,
    pub dates_spoken: &'static str,
    pub start: &'static str,
    /// `None` means the row is still running.
    pub end: Option<&'static str>,
    pub group: Group,
    pub power_up_order: u32,
    pub caption_link: Link,
    pub caption_tail: Option<&'static str>,
}

const ROLE_LINK: &str = "See the role";
const PROJECT_LINK: &str = "See the project";
const PROJECT_TITLE: &str = "Project";

pub const ROWS: [Row; 7] = [
    Row {
        id: "wells-fargo",
        name: "Wells Fargo",
        title: "Software Engineer III (Full-Stack)",
        dates_text: "Mar 2026 to now",
        dates_spoken: "March 2026 to now",
        start: "2026-03",
        end: None,
        group: Group::Jobs,
        power_up_order: 5,
        caption_link: Link { text: ROLE_LINK, href: "#wells-fargo" },
        caption_tail: None,
    },
    Row {
        id: "dominos-backend",
        name: "Domino's",
        title: "Backend Developer",
        dates_text: "Apr 2025 to Feb 2026",
        dates_spoken: "April 2025 to February 2026",
        start: "2025-04",
        end: Some("2026-02"),
        group: Group::Jobs,
        power_up_order: 3,
        caption_link: Link { text: ROLE_LINK, href: "#dominos-backend" },
        caption_tail: None,
    },
    Row {
        id: "bootcamp",
        name: "UNC Charlotte",
        title: "Coding Bootcamp",
        dates_text: "Dec 2024 to Mar 2025",
        dates_spoken: "December 2024 to March 2025",
        start: "2024-12",
        end: Some("2025-03"),
        group: Group::Jobs,
        power_up_order: 2,
        caption_link: Link { text: "See education", href: "#bootcamp" },
        caption_tail: None,
    },
    Row {
        id: "dominos-support",
        name: "Domino's",
        title: "Support Technician (Tier 1/2)",
        dates_text: "Mar 2024 to Dec 2024",
        dates_spoken: "March 2024 to December 2024",
        start: "2024-03",
        end: Some("2024-12"),
        group: Group::Jobs,
        power_up_order: 1,
        caption_link: Link { text: ROLE_LINK, href: "#dominos-support" },
        caption_tail: Some("Support work, before the engineering roles."),
    },
    Row {
        id: "treno",
        name: "Treno",
        title: PROJECT_TITLE,
        dates_text: "Dec 2026 to now",
        dates_spoken: "December 2026 to now",
        start: "2026-12",
        end: None,
        group: Group::Projects,
        power_up_order: 7,
        caption_link: Link { text: PROJECT_LINK, href: "#treno" },
        caption_tail: None,
    },
    Row {
        id: "citadel-ops",
        name: "Citadel Ops",
        title: PROJECT_TITLE,
        dates_text: "Nov 2025 to now",
        dates_spoken: "November 2025 to now",
        start: "2025-11",
        end: None,
        group: Group::Projects,
        power_up_order: 4,
        caption_link: Link { text: PROJECT_LINK, href: "#citadel-ops" },
        caption_tail: None,
    },
    Row {
        id: "builds",
        name: "Builds",
        title: "Six personal projects",
        dates_text: "Jul 2026 to now",
        dates_spoken: "July 2026 to now",
        start: "2026-07",
        end: None,
        group: Group::Projects,
        power_up_order: 6,
        caption_link: Link { text: "See the builds", href: "#builds" },
        caption_tail: None,
    },
];

pub fn row(id: &str) -> &'static Row {
    ROWS.iter().find(|row| row.id == id).expect("known timeline row")
}

pub const SKILL_GROUPS: [(&str, &str); 4] = [
    ("languages", "Languages"),
    ("backend-frontend", "Backend and frontend"),
    ("data-cloud", "Data and cloud"),
    ("ai-practices", "AI and practices"),
];

/// How a skill was used in a row: verified from the record, or assumed and listed for review.
#[derive(Clone, Copy, PartialEq, Eq, Debug)]
pub enum Use {
    Verified,
    Assumed,
}

pub struct Skill {
    pub id: &'static str,
    pub name: &'static str,
    pub group: &'static str,
    pub sublabel: Option<&'static str>,
    pub used_in: &'static [(&'static str, Use)],
}

const CLOUD: Option<&str> = Some("Google Cloud");
const AGENTS: Option<&str> = Some("AI coding agents");
use Use::{Assumed as A, Verified as V};

pub const SKILLS: [Skill; 37] = [
    Skill { id: "java", name: "Java", group: "languages", sublabel: None, used_in: &[("wells-fargo", V)] },
    Skill {
        id: "go",
        name: "Go",
        group: "languages",
        sublabel: None,
        used_in: &[("dominos-backend", V), ("citadel-ops", V), ("builds", V)],
    },
    Skill {
        id: "typescript",
        name: "TypeScript",
        group: "languages",
        sublabel: None,
        used_in: &[("bootcamp", V), ("treno", V), ("citadel-ops", V), ("builds", V)],
    },
    Skill {
        id: "javascript",
        name: "JavaScript",
        group: "languages",
        sublabel: None,
        used_in: &[("wells-fargo", A), ("bootcamp", V), ("builds", V)],
    },
    Skill { id: "python", name: "Python", group: "languages", sublabel: None, used_in: &[("builds", V)] },
    Skill {
        id: "sql",
        name: "SQL",
        group: "languages",
        sublabel: None,
        used_in: &[("wells-fargo", V), ("dominos-backend", A), ("treno", V), ("builds", V)],
    },
    Skill { id: "rust", name: "Rust", group: "languages", sublabel: None, used_in: &[("treno", V), ("builds", V)] },
    Skill { id: "kotlin", name: "Kotlin", group: "languages", sublabel: None, used_in: &[] },
    Skill {
        id: "spring-boot",
        name: "Spring Boot",
        group: "backend-frontend",
        sublabel: None,
        used_in: &[("wells-fargo", V)],
    },
    Skill {
        id: "gin",
        name: "Gin",
        group: "backend-frontend",
        sublabel: None,
        used_in: &[("dominos-backend", V), ("citadel-ops", V)],
    },
    Skill {
        id: "node-js",
        name: "Node.js",
        group: "backend-frontend",
        sublabel: None,
        used_in: &[("bootcamp", A), ("builds", V)],
    },
    Skill { id: "express", name: "Express", group: "backend-frontend", sublabel: None, used_in: &[("bootcamp", V)] },
    Skill {
        id: "rest",
        name: "REST",
        group: "backend-frontend",
        sublabel: None,
        used_in: &[("wells-fargo", A), ("dominos-backend", V), ("citadel-ops", A)],
    },
    Skill {
        id: "websockets",
        name: "WebSockets",
        group: "backend-frontend",
        sublabel: None,
        used_in: &[("citadel-ops", V)],
    },
    Skill {
        id: "react",
        name: "React",
        group: "backend-frontend",
        sublabel: None,
        used_in: &[("bootcamp", V), ("citadel-ops", V), ("builds", V)],
    },
    Skill { id: "react-native", name: "React Native", group: "backend-frontend", sublabel: None, used_in: &[] },
    Skill {
        id: "angularjs",
        name: "AngularJS",
        group: "backend-frontend",
        sublabel: None,
        used_in: &[("wells-fargo", V)],
    },
    Skill {
        id: "sql-server",
        name: "Microsoft SQL Server",
        group: "data-cloud",
        sublabel: None,
        used_in: &[("wells-fargo", V)],
    },
    Skill {
        id: "postgresql",
        name: "PostgreSQL",
        group: "data-cloud",
        sublabel: None,
        used_in: &[("dominos-backend", V), ("bootcamp", V), ("treno", V), ("citadel-ops", V)],
    },
    Skill { id: "mongodb", name: "MongoDB", group: "data-cloud", sublabel: None, used_in: &[("dominos-backend", V)] },
    Skill { id: "sqlite", name: "SQLite", group: "data-cloud", sublabel: None, used_in: &[("builds", V)] },
    Skill { id: "cloud-run", name: "Cloud Run", group: "data-cloud", sublabel: CLOUD, used_in: &[("citadel-ops", V)] },
    Skill {
        id: "compute-engine",
        name: "Compute Engine",
        group: "data-cloud",
        sublabel: CLOUD,
        used_in: &[("citadel-ops", V)],
    },
    Skill { id: "cloud-sql", name: "Cloud SQL", group: "data-cloud", sublabel: CLOUD, used_in: &[("citadel-ops", A)] },
    Skill {
        id: "cloud-build",
        name: "Cloud Build",
        group: "data-cloud",
        sublabel: CLOUD,
        used_in: &[("citadel-ops", A)],
    },
    Skill {
        id: "secret-manager",
        name: "Secret Manager",
        group: "data-cloud",
        sublabel: CLOUD,
        used_in: &[("citadel-ops", V)],
    },
    Skill { id: "docker", name: "Docker", group: "data-cloud", sublabel: None, used_in: &[("citadel-ops", V)] },
    Skill {
        id: "instruction-design",
        name: "Instruction design",
        group: "ai-practices",
        sublabel: AGENTS,
        used_in: &[("wells-fargo", V), ("citadel-ops", A), ("builds", V)],
    },
    Skill {
        id: "verification-guardrails",
        name: "Verification guardrails",
        group: "ai-practices",
        sublabel: AGENTS,
        used_in: &[("wells-fargo", V), ("citadel-ops", V), ("builds", V)],
    },
    Skill {
        id: "multi-model-review",
        name: "Multi-model review",
        group: "ai-practices",
        sublabel: AGENTS,
        used_in: &[("citadel-ops", V), ("builds", V)],
    },
    Skill { id: "mcp", name: "MCP", group: "ai-practices", sublabel: None, used_in: &[("builds", V)] },
    Skill {
        id: "distributed-systems",
        name: "Distributed systems",
        group: "ai-practices",
        sublabel: None,
        used_in: &[("treno", V), ("citadel-ops", V)],
    },
    Skill { id: "ci-cd", name: "CI/CD", group: "ai-practices", sublabel: None, used_in: &[("citadel-ops", A)] },
    Skill {
        id: "staged-rollouts",
        name: "Staged rollouts",
        group: "ai-practices",
        sublabel: None,
        used_in: &[("citadel-ops", V)],
    },
    Skill {
        id: "observability",
        name: "Observability",
        group: "ai-practices",
        sublabel: None,
        used_in: &[("citadel-ops", V)],
    },
    Skill {
        id: "oauth-pkce",
        name: "OAuth 2.0 and PKCE",
        group: "ai-practices",
        sublabel: None,
        used_in: &[("citadel-ops", V), ("builds", V)],
    },
    Skill { id: "webauthn", name: "WebAuthn", group: "ai-practices", sublabel: None, used_in: &[("citadel-ops", V)] },
];

impl Skill {
    pub fn uses(&self, row: &str) -> bool {
        self.used_in.iter().any(|(id, _)| *id == row)
    }
}

/// A caption part: plain text or a link.
pub enum Part {
    Text(String),
    Link { text: &'static str, href: &'static str },
}

pub fn row_caption(row: &Row) -> Vec<Part> {
    let title = if row.group == Group::Projects { row.title.to_lowercase() } else { row.title.to_string() };
    let count = SKILLS.iter().filter(|skill| skill.uses(row.id)).count();
    let tail = match row.caption_tail {
        Some(tail) => tail.to_string(),
        None => format!("{count} skills."),
    };
    vec![
        Part::Text(format!("{}, {title}. {}. {tail}", row.name, row.dates_text)),
        Part::Text(" ".to_string()),
        Part::Link { text: row.caption_link.text, href: row.caption_link.href },
    ]
}

pub fn skill_caption(skill: &Skill) -> String {
    let mut names: Vec<&str> = Vec::new();
    for row in &ROWS {
        if skill.uses(row.id) && !names.contains(&row.name) {
            names.push(row.name);
        }
    }
    match names.as_slice() {
        [] => format!("{}: used outside the roles shown here.", skill.name),
        [one] => format!("{}: used at {one}.", skill.name),
        [rest @ .., last] => format!("{}: used at {} and {last}.", skill.name, rest.join(", ")),
    }
}

// ---------------------------------------------------------------------------------------------
// Work (the public-safe outcomes view: title, problem and outcome only)

pub const WORK_INTRO: &str = "Try four examples from my work on expense compliance.";
pub const WORK_DISCLAIMER: &str = "These case studies describe general engineering patterns. They contain no proprietary code, data, system names or screenshots, and they are not endorsed by Wells Fargo.";

pub struct Brief {
    pub id: &'static str,
    pub title: &'static str,
    pub problem: &'static [&'static str],
    pub outcome: &'static str,
}

pub const WORK_PANELS: [Brief; 4] = [
    Brief {
        id: "funnel",
        title: "Entity-matching funnel",
        problem: &[
            confirm("A screening engine has to decide whether an incoming name is an entity on a master list."),
            confirm("The same entity gets written many ways, so simple matching raises alerts that aren't real."),
        ],
        outcome: "About 80% fewer false-positive alerts in production",
    },
    Brief {
        id: "pipeline",
        title: "Multi-step ingestion framework",
        problem: &[
            confirm("Data-loading jobs each handled scheduling, failure and cancellation in their own way."),
            confirm("I proposed one reusable framework, got it approved and built it."),
        ],
        outcome: "Built in two weeks, adopted by other teams",
    },
    Brief {
        id: "rules-engine",
        title: "Dry runs for screening rules",
        problem: &[
            confirm("Administrators test a rule with a dry run before switching it on."),
            confirm("Keyword screening took minutes, which made dry runs impractical."),
        ],
        outcome: "Minutes to seconds",
    },
    Brief {
        id: "agent-instructions",
        title: "Instruction files for AI coding agents",
        problem: &[
            "I wrote reusable instructions that give coding agents the project context, the task and the checks a change must pass. Teams can start from the same instructions and review the result against the same criteria.",
        ],
        outcome: "Adopted by multiple teams",
    },
];

// ---------------------------------------------------------------------------------------------
// Projects and their case studies

pub const PROJECTS_INTRO: &str = "A 14-app suite I’m building and a cloud platform I run.";
pub const CASE_STUDY_LINK: &str = "Read the case study";

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Model {
    Approval,
    Reconciler,
}

pub enum Block {
    Paragraph(&'static str),
    Unordered(&'static [&'static str]),
}

pub struct CaseSection {
    pub id: &'static str,
    pub title: &'static str,
    pub blocks: &'static [Block],
}

pub struct Project {
    pub id: &'static str,
    pub href: &'static str,
    pub title: &'static str,
    pub context: &'static str,
    pub problem: &'static str,
    pub outcome: &'static str,
    pub note: &'static str,
    pub model: Model,
    pub page_context: &'static str,
    pub roadmap: Option<Link>,
    pub page_title: &'static str,
    pub description: &'static str,
    pub role: &'static str,
    pub stack: &'static str,
    pub sections: &'static [CaseSection],
}

pub const CASE_STUDY_BACK: Link = Link { text: "All projects", href: "/#projects" };
pub const FACT_LABELS: [&str; 3] = ["Role", "Stack", "Outcome"];
pub const BACK_TO_PORTFOLIO: Link = Link { text: "Back to the portfolio", href: "/" };

// The planned suite and an example project moving through six of its apps.
pub const TRENO_SUITE: [(&str, &[(&str, &str)]); 3] = [
    (
        "Office",
        &[
            ("Vault", "Files and storage"),
            ("Folio", "Documents and wikis"),
            ("Tally", "Spreadsheets and formulas"),
            ("Stage", "Slides and live presentations"),
            ("Easel", "Shared whiteboards"),
        ],
    ),
    (
        "Operations and communication",
        &[
            ("Cadence", "Projects, issues and sprints"),
            ("Accord", "Clients and deals"),
            ("Relay", "Chat, voice and video calls"),
            ("Courier", "Email"),
            ("Tempo", "Calendars and scheduling"),
        ],
    ),
    (
        "Creative tools",
        &[
            ("Chroma", "Photo editing"),
            ("Glyph", "Vector illustration"),
            ("Imprint", "PDF editing and signing"),
            ("Spool", "Video editing with AI assistance"),
        ],
    ),
];

pub const TRENO_LAUNCH: [(&str, &str); 6] = [
    ("Relay", "A producer invites an AI agent to the kickoff call."),
    ("Folio", "The agent drafts a brief while the team talks."),
    ("Cadence", "The producer reviews tasks and assigns owners."),
    ("Spool", "An editor cuts the video using the shared brief."),
    ("Stage", "The team adds the video to the pitch deck."),
    ("Courier", "The producer approves the email to the client."),
];

pub const PROJECTS: [Project; 2] = [
    Project {
        id: "treno",
        href: "/projects/treno/",
        title: "Treno",
        context: "14 apps for teams and AI agents, in development",
        problem: "I’m designing one workspace for calls, documents, projects and creative work.",
        outcome: "A project from kickoff to delivery",
        note: "Try one decision in the project board. Should an agent move a task after a teammate edits it?",
        model: Model::Approval,
        page_context: "I’m building a suite of 14 apps where people and AI agents work together in real time, from the first call to the final cut.",
        roadmap: Some(Link { text: "Explore all 14 apps", href: "#suite" }),
        page_title: "Treno, a 14-app suite for teams and AI agents - Adi Patel",
        description: "I’m building Treno to connect office work, calls, projects and creative production. Follow a launch through six of the 14 planned apps and try an AI approval.",
        role: "Product design and full-stack development",
        stack: "Rust, PostgreSQL, TypeScript, HTML and CSS",
        sections: &[
            CaseSection {
                id: "problem",
                title: "One project across apps",
                blocks: &[
                    Block::Paragraph(
                        "A client changes the launch date on a call. A week later, the editor is cutting a video against the old brief. The decision is buried in a chat that the editor never saw.",
                    ),
                    Block::Paragraph(
                        "I want a teammate to open the edit, find the current brief and trace that date back to the meeting. The call, document, tasks and footage would stay linked, with one search across everything that person can access.",
                    ),
                ],
            },
            CaseSection {
                id: "approach",
                title: "Working with agents",
                blocks: &[
                    Block::Paragraph(
                        "In the experience I’m designing, you can invite an AI agent into a call. While you talk, it can draft a brief, sketch a whiteboard or prepare slides beside the video. Everyone can see what the agent is doing. You can redirect it, pause it or ask it to leave.",
                    ),
                    Block::Paragraph(
                        "You choose what the agent can read and change. You can review a proposed edit in place and approve the exact email before it goes to a client. Follow-ups from different apps collect in one review inbox.",
                    ),
                ],
            },
            CaseSection {
                id: "decisions",
                title: "Control over the work",
                blocks: &[Block::Unordered(&[
                    "People can use the suite with AI turned off. Editing together, finding a file and recovering a draft should never depend on an AI service.",
                    "The design keeps client deliverables separate from internal notes. A link to a related file never grants access to that file.",
                    "I’m designing exports to include editable originals, open formats and the relationships between items so a team can take its work with it.",
                ])],
            },
            CaseSection {
                id: "progress",
                title: "What I’ve built",
                blocks: &[
                    Block::Paragraph(
                        "I built the shared platform in Rust and PostgreSQL, a TypeScript interface and a working Cadence project board. My Desk prototype connects early versions of Vault, Folio, Accord, Relay and Courier. The other eight apps are on the roadmap.",
                    ),
                    Block::Paragraph(
                        "The platform checks the versions of the items an agent read before applying an approved change. An edit to a related item blocks the proposal. The approval, the edit and its receipt commit together.",
                    ),
                    Block::Paragraph(
                        "I tested recovery by stopping the active server 20 times with synthetic data. On one machine, median recovery time fell from 10.29 seconds to 1.17 seconds.",
                    ),
                ],
            },
            CaseSection {
                id: "limits",
                title: "What the model leaves out",
                blocks: &[Block::Paragraph(
                    "This example runs locally with one fictional task and a scripted proposal. In Treno, an agent also needs permission to work on each item it reads or changes.",
                )],
            },
        ],
    },
    Project {
        id: "citadel-ops",
        href: "/projects/citadel-ops/",
        title: "Citadel Ops",
        context: "Game automation on Google Cloud",
        problem: "I built the dashboard and the cloud service that keep game sessions running around the clock.",
        outcome: "60 runtimes per cell",
        note: "Each cell runs multiple game sessions on one machine. Higher capacity cut my cloud costs.",
        model: Model::Reconciler,
        page_context: "I run a game automation platform on Google Cloud. Each cell now supports 60 runtimes.",
        roadmap: None,
        page_title: "Citadel Ops, a game automation platform - Adi Patel",
        description: "I built and operate a game automation platform on Google Cloud. Explore how I place 60 runtimes per cell and keep them running during a surge.",
        role: "Design, build and operations",
        stack: "Go, Gin, React, TypeScript, PostgreSQL, Google Cloud",
        sections: &[
            CaseSection {
                id: "problem",
                title: "Problem",
                blocks: &[Block::Paragraph(
                    "Players start and manage automation sessions from a web dashboard. Each session needs a running copy of the game client, called a runtime. I needed to keep those runtimes available through traffic spikes, failures and releases.",
                )],
            },
            CaseSection {
                id: "approach",
                title: "Approach",
                blocks: &[Block::Paragraph(
                    "I built a React and TypeScript dashboard backed by a Go service on Cloud Run. It records what players request in PostgreSQL. A controller compares that list with the runtimes on each Compute Engine instance, or cell, and starts or stops runtimes to match.",
                )],
            },
            CaseSection {
                id: "decisions",
                title: "Decisions",
                blocks: &[Block::Unordered(&[
                    CITADEL_DESIRED_STATE,
                    "PostgreSQL advisory locks serialize the work, and an epoch number fences out a stale writer. A controller that stalled cannot act on old information.",
                    "The scheduler checks CPU and memory load before assigning a runtime. A busy cell keeps its existing work but takes no new requests.",
                    "Sign-in uses passkeys (WebAuthn) and OAuth with PKCE. Stored credentials are sealed with AES-256-GCM.",
                    "Releases go out in stages, with health gates and rollback.",
                    "A monitor probes production every five minutes and starts an AI incident agent that works under read-only guardrails. Any hotfix needs approval from more than one model.",
                ])],
            },
            CaseSection {
                id: "how-it-is-built",
                title: "How it is built",
                blocks: &[Block::Paragraph(
                    "I build it with AI coding agents, working from structured specs, automated tests and monitoring guardrails.",
                )],
            },
            CaseSection {
                id: "result",
                title: "Result",
                blocks: &[Block::Paragraph(
                    "I increased capacity from 5 to 60 runtimes per cell. That let me serve the same number of game sessions on fewer machines and cut cloud costs.",
                )],
            },
            CaseSection {
                id: "limits",
                title: "What the model leaves out",
                blocks: &[Block::Paragraph(
                    "The simulation uses three cells, each with room for 60 runtimes. It places runtimes in groups of ten and simplifies controller handoff to a single lock and a version number.",
                )],
            },
        ],
    },
];

const CITADEL_DESIRED_STATE: &str = "Desired state, not commands. The stored state says what should exist, and the reconciler makes it so again after any failure.";
/// The two confirmed sentences that make up `CITADEL_DESIRED_STATE`.
pub const CITADEL_CONFIRMED: [&str; 2] = [
    confirm("Desired state, not commands."),
    confirm("The stored state says what should exist, and the reconciler makes it so again after any failure."),
];

pub fn project(id: &str) -> &'static Project {
    PROJECTS.iter().find(|project| project.id == id).expect("known project")
}

// ---------------------------------------------------------------------------------------------
// Additional projects grouped by subject, with the stage visible on every entry.
pub struct ProjectGroup {
    pub id: &'static str,
    pub name: &'static str,
    pub items: &'static [(&'static str, &'static str, &'static str)],
}

pub const MORE_PROJECTS: [ProjectGroup; 4] = [
    ProjectGroup {
        id: "home-projects",
        name: "Home design and automation",
        items: &[
            (
                "My Custom Home",
                "In development",
                "I’m building a studio that turns a household’s design choices into a floor plan and a 3D model while keeping personal details out of the rendering process.",
            ),
            (
                "Home Architecture Design",
                "Prototype",
                "I built a 3D walkthrough for trying room layouts, furniture and finishes. The walkthrough and Blender renders use the same geometry.",
            ),
            (
                "AI Home Automation",
                "Design",
                "I’m designing local controls that work even when the AI is offline. A bedside dial and a wall panel could control the same receiver.",
            ),
        ],
    },
    ProjectGroup {
        id: "apps",
        name: "Apps and services",
        items: &[
            (
                "ServersMetrics",
                "Live",
                "I built a search tool for Rust game servers. Players can compare population, reset schedules and busy hours against the times they play.",
            ),
            (
                "NFL Fantasy Companion",
                "Private testing",
                "My iPhone app simulates weekly matchups and compares lineups by win probability using the league’s own scoring rules.",
            ),
            (
                "AI Workflow Agency",
                "Pilot design",
                "I built a demo that checks completed service tickets against billing rules and flags exceptions for a supervisor.",
            ),
            (
                "Local office suite",
                "Prototype",
                "I connected a Nextcloud workspace, Plane boards and collaborative office tools so one sign-in opens projects, documents and spreadsheets.",
            ),
        ],
    },
    ProjectGroup {
        id: "experiments",
        name: "AI experiments",
        items: &[
            (
                "AI Mathematics",
                "Working app",
                "I built animated lessons about open math problems, with reading guides for recent papers pulled from arXiv.",
            ),
            (
                "Weight Trainer",
                "Research",
                "I compare a small language model’s answers before and after targeted changes to its weights, using the same benchmark each time.",
            ),
            (
                "LLM Trading Bot",
                "Simulation",
                "A language model proposes paper trades from a market summary. Rust enforces limits and records decisions so I can replay them without placing real orders.",
            ),
        ],
    },
    ProjectGroup {
        id: "concepts",
        name: "Early concepts",
        items: &[
            (
                "Agentic Code Change Tracking",
                "Concept",
                "Trace a code change back to the agent, conversation and decision behind it across multiple repositories.",
            ),
            (
                "Language Model Playground",
                "Concept",
                "Follow a prompt from tokens to predictions and compare how different model architectures handle it.",
            ),
            (
                "Co Trade Platform",
                "Concept",
                "Explore a trading interface that brings several asset types into one view and lets people adjust the workspace through conversation.",
            ),
        ],
    },
];

// ---------------------------------------------------------------------------------------------
// Builds

pub struct Excerpt {
    pub caption: &'static str,
    pub path: &'static str,
    pub language: &'static str,
    pub first_line: u32,
    pub last_line: u32,
    pub text: &'static str,
}

pub struct Build {
    pub id: &'static str,
    pub name: &'static str,
    pub context: &'static str,
    /// The status word and whether its lamp is lit.
    pub status: Option<(&'static str, bool)>,
    pub started: Option<&'static str>,
    pub what_it_does: &'static str,
    pub how_its_built: &'static [&'static str],
    pub one_idea: &'static str,
    pub stack: &'static [&'static str],
    pub excerpt: Excerpt,
    pub show_excerpt: bool,
    /// Empty, or `https://github.com/AdiPatel095/<repo>` once the repository is public.
    pub source_url: &'static str,
}

pub const MEASURED_DISPLAY: &str = "Nov 21, 2026";

pub const FEATURE_INTRO: &str = "A strategy game, two open-source adaptations and three tools I use.";

pub struct Feature {
    pub id: &'static str,
    pub title: &'static str,
    pub context: &'static str,
    pub body: &'static str,
    pub credit: Option<fn() -> Vec<Part>>,
}

fn threadpilot_credit() -> Vec<Part> {
    vec![
        Part::Text("T3 Tools, Inc. and the ".into()),
        Part::Link {
            text: "open-source contributors",
            href: "https://github.com/pingdotgg/t3code/graphs/contributors",
        },
        Part::Text(" built ".into()),
        Part::Link { text: "T3 Code", href: "https://github.com/pingdotgg/t3code" },
        Part::Text(". ThreadPilot is my unofficial fork, independent of T3 Tools.".into()),
    ]
}

pub const FEATURES: [Feature; 2] = [
    Feature {
        id: "hexthrone",
        title: "HexThrone",
        context: "LockStone Studios",
        body: "I’m building a 3D strategy game where players grow a castle, manage supplies and move armies across a hex map. Rust simulates each move. My TypeScript and WebGL client brings the same world to mouse and touch screens.",
        credit: None,
    },
    Feature {
        id: "threadpilot",
        title: "ThreadPilot",
        context: "An agent-first customization of T3 Code",
        body: "I adapted T3 Code to keep several coding tasks moving at once. I can give each assistant a specific job, interrupt by voice, compare their reviews and continue a conversation from my phone.",
        credit: Some(threadpilot_credit),
    },
];

pub const BUILDS: [Build; 4] = [
    Build {
        id: "ledger",
        name: "Ledger",
        context: "Household budgeting and long-term planning",
        status: Some(("In use", true)),
        started: Some("Nov 5, 2026"),
        what_it_does: "I built Ledger to see what I can spend today and how a change in income, bills or debt payments affects the next few decades.",
        how_its_built: &[
            confirm("One React app runs on iPhone, iPad and Mac. A Node.js service stores the budget in SQLite."),
            "I can ask for a change by voice or text, then review the proposed edits before they reach my budget.",
        ],
        one_idea: "The model never writes to the database. It proposes, and the server validates every change against the current data before it applies any of them.",
        stack: &["Swift", "SwiftUI", "TypeScript", "React", "Node.js", "SQLite", "Whisper", "MCP", "OAuth with PKCE"],
        excerpt: Excerpt {
            caption: "validate every change, then apply",
            path: "server/src/lea.ts",
            language: "TypeScript",
            first_line: 260,
            last_line: 276,
            text: include_str!("../web/excerpts/ledger.txt"),
        },
        show_excerpt: true,
        source_url: "",
    },
    Build {
        id: "session-atlas",
        name: "Session Atlas",
        context: "Usage dashboard for AI coding sessions",
        status: Some(("In use", true)),
        started: Some("Jul 2026"),
        what_it_does: "I built a local dashboard that combines Codex, Claude Code and Cursor usage and estimates what those sessions would cost at API prices.",
        how_its_built: &[confirm(
            "A Go service embeds the dashboard and reads session files without changing them. Caching cut a repeat scan of about 4.8 GB on my machine from 7.66 seconds to 0.099 seconds.",
        )],
        one_idea: "A request can be logged in more than one file. The analyzer keeps the latest usage snapshot for each request ID, so every request is counted once.",
        stack: &["Go", "JavaScript", "HTML", "CSS"],
        excerpt: Excerpt {
            caption: "count each request once",
            path: "ClaudeAnalyzer.go",
            language: "Go",
            first_line: 33,
            last_line: 50,
            text: include_str!("../web/excerpts/session-atlas.txt"),
        },
        show_excerpt: true,
        source_url: "",
    },
    Build {
        id: "brw",
        name: "BRW",
        context: "A shared browser for people and agents",
        status: Some(("In use", true)),
        started: Some("Nov 21, 2026"),
        what_it_does: "I extended the open-source agent-browser project so I can see the full Chrome window an agent is using and step in when needed.",
        how_its_built: &[confirm(
            "The viewer streams the desktop window, including tabs and browser controls. I also worked on reducing the bandwidth needed to watch a remote session.",
        )],
        one_idea: "In an earlier version, I checked the browser address before connecting. An unexpected port, path or query stopped the connection.",
        stack: &["Rust", "TypeScript", "Chrome DevTools Protocol", "MCP"],
        excerpt: Excerpt {
            caption: "accept only the expected endpoint",
            path: "src/cdp/discovery.ts",
            language: "TypeScript",
            first_line: 12,
            last_line: 18,
            text: include_str!("../web/excerpts/brw.txt"),
        },
        show_excerpt: true,
        source_url: "",
    },
    Build {
        id: "agent-skills",
        name: "Agent skills",
        context: "Shared skills and the workflow rule for my coding agents",
        status: Some(("In use", true)),
        started: Some("Nov 18, 2026"),
        what_it_does: "I keep reusable instructions for coding, design and testing in one repository. My agents can start with the same review criteria on every machine.",
        how_its_built: &[
            "A Python tool with no dependencies installs the skills for each agent, collects edits back into the repository, and reports whether a machine is in sync.",
        ],
        one_idea: "Two different edits of the same skill are a conflict. The tool reports it and collects nothing, so one copy never silently overwrites the other.",
        stack: &["Python", "Markdown"],
        excerpt: Excerpt {
            caption: "two edits are a conflict",
            path: "tools/skills_sync.py",
            language: "Python",
            first_line: 409,
            last_line: 425,
            text: include_str!("../web/excerpts/agent-skills.txt"),
        },
        show_excerpt: true,
        source_url: "",
    },
];

pub const BUILDS_INTRO: [&str; 2] = [
    "I use AI coding agents to build my own tools.",
    confirm(
        "For newer tools, I write the design and requirements, split the work into tasks, then review and test the result.",
    ),
];
pub const BUILD_FACT_STARTED: &str = "Started";
pub const BUILD_OUTLINE: [&str; 3] = ["What it does", "How it's built", "One idea from the code"];
pub const BUILD_STACK_PREFIX: &str = "Stack:";
pub const SOURCE_TEXT: &str = "Source on GitHub";

pub fn excerpt_summary(caption: &str) -> String {
    format!("Code: {caption}")
}
pub fn excerpt_region_label(path: &str) -> String {
    format!("Code from {path}")
}
pub fn excerpt_note(first: u32, last: u32) -> String {
    format!("Lines {first} to {last}, as of {MEASURED_DISPLAY}.")
}
pub fn source_aria_label(name: &str) -> String {
    format!("Source of {name} on GitHub")
}

pub fn notes_line() -> String {
    let sources = BUILDS.iter().filter(|build| !build.source_url.is_empty()).count();
    notes_line_for(sources, BUILDS.len())
}

/// The Builds notes line when `sources` of `total` builds link their public repository.
pub fn notes_line_for(sources: usize, total: usize) -> String {
    let measured = format!("Code excerpts are snapshots from {MEASURED_DISPLAY}.");
    if sources == 0 {
        format!("{measured} The repositories are private for now.")
    } else if sources < total {
        format!("{measured} The other repositories are private for now.")
    } else {
        measured
    }
}

pub const SITE_FLOW_TITLE: &str = "How this site was made";
pub const SITE_FLOW_LEAD: &str =
    confirm("I built this site in six stages. At each stage, an agent passes a written brief to the next session.");
pub const SITE_FLOW_STAGES_LABEL: &str = "Stages";
pub const SITE_FLOW_STAGES: [(&str, &str); 6] = [
    ("1 Brief", "director"),
    ("2 Design", "designer"),
    ("3 Requirements", "director"),
    ("4 Work packages", "lead"),
    ("5 Build", "implementers"),
    ("6 Acceptance", "director"),
];
pub const SITE_FLOW_CAPTION: &str =
    "Findings from review and from the acceptance check go back through the lead to an implementer.";
pub const SITE_FACTS: [(&str, &str); 3] =
    [("First commit", "Nov 21, 2026"), ("Acceptance criteria", "96"), ("Automated tests", "444")];
/// Empty, or the public repository of this site.
pub const SITE_SOURCE_URL: &str = "";

/// Builds source URLs must be empty or point at a repository under the GitHub profile, and
/// excerpts stay within 20 lines.
pub fn validate_source_url(url: &str) -> Result<(), String> {
    if url.is_empty() {
        return Ok(());
    }
    let prefix = format!("{}/", GITHUB.href);
    let repo = url.strip_prefix(&prefix).map(|rest| rest.strip_suffix('/').unwrap_or(rest));
    match repo {
        Some(repo)
            if !repo.is_empty()
                && repo != "."
                && repo != ".."
                && repo.chars().all(|c| c.is_ascii_alphanumeric() || "_.-".contains(c)) =>
        {
            Ok(())
        }
        _ => Err(format!("Builds source URLs must be empty or point to {prefix}<repo>.")),
    }
}

pub fn validate_builds() -> Result<(), String> {
    validate_source_url(SITE_SOURCE_URL)?;
    for build in &BUILDS {
        validate_source_url(build.source_url)?;
        let text = build.excerpt.text;
        let lines = text.split('\n').count() - usize::from(text.ends_with('\n'));
        if lines > 20 {
            return Err(format!("Builds excerpt for {} has {lines} lines. The maximum is 20.", build.id));
        }
    }
    Ok(())
}

// ---------------------------------------------------------------------------------------------
// Experience and education

pub struct Role {
    pub row: &'static str,
    pub bullets: &'static [&'static str],
}

pub const EXPERIENCE: [Role; 3] = [
    Role {
        row: "wells-fargo",
        bullets: &[
            "Build end-to-end features for an enterprise expense-compliance application across AngularJS, Java and Spring Boot, and SQL Server.",
            "Proposed and delivered a reusable multi-step ingestion framework in two weeks. Other teams adopted it.",
            "Built a three-tier entity-matching funnel that cut false-positive alerts by about 80%.",
            "Cut rules-engine runtime from minutes to seconds and made targeted workflows 25 to 50% faster.",
            "Wrote AI coding-agent instruction files and verification workflows that multiple teams adopted.",
            "Investigated and fixed security vulnerabilities found by AI agent-based security scans.",
            "Shipped UX refinements across two releases and worked with the lead developer on release prep, production deployment and post-release validation.",
        ],
    },
    Role {
        row: "dominos-backend",
        bullets: &[
            "Joined a mature Go microservices platform and shipped production enhancements independently within four months.",
            "Built and maintained services for Pulse Web Reporting and the consumer mobile and web apps.",
            "Delivered REST endpoints in Gin for the Pulse 4.0 Application Suite, deployed to thousands of franchise locations, and agreed API contracts with frontend and project teams.",
            "Queried PostgreSQL and MongoDB for reporting and consumer apps.",
        ],
    },
    Role {
        row: "dominos-support",
        bullets: &[
            "Tier 1 and 2 point-of-sale support and ServiceNow incident triage for systems serving more than 6,000 U.S. franchise locations.",
            "Where I learned to debug and to follow data through a system, before moving into backend engineering.",
        ],
    },
];

pub struct School {
    pub name: &'static str,
    pub title: &'static str,
    pub dates: Option<&'static str>,
    pub body: &'static str,
}

pub fn schools() -> [School; 2] {
    let bootcamp = row("bootcamp");
    [
        School {
            name: "University of North Carolina at Charlotte",
            title: bootcamp.title,
            dates: Some(bootcamp.dates_text),
            body: "JavaScript and Express, React and TypeScript, PostgreSQL, cloud deployment.",
        },
        School {
            name: "Central Piedmont Community College",
            title: "Associate in Arts, in progress",
            dates: None,
            body: "Computer science transfer track.",
        },
    ]
}

// ---------------------------------------------------------------------------------------------
// Contact and clipboard

pub const COPY_LABEL: &str = "Copy";
pub const COPY_EMAIL_ARIA_LABEL: &str = "Copy email address";
pub const COPY_EMAIL_ANNOUNCEMENT: &str = "Email address copied";
pub const CONTACT_CARD_LABEL: &str = "Contact card";
pub const DOWNLOAD_ACTION: &str = "Download";

// ---------------------------------------------------------------------------------------------
// The Treno diagram and its client share these statements through the rendered HTML.
pub const APPROVAL_TASK: &str = "Propose a move, then edit the task before approving.";
pub const APPROVAL_CAPTION: &str = "A simulated Cadence task. No AI service is connected.";
pub const APPROVAL_STATEMENTS: [&str; 3] = [
    "The agent proposes a move. You decide whether to apply it.",
    "An edit makes the old proposal invalid, even if the task stays in the same column.",
    "Approving a fresh proposal moves the task and records your decision.",
];

// The reconciler client mirrors this copy in web/ts/models/reconciler/copy.ts.
pub struct ReconcilerCopy {
    pub task: &'static str,
    pub caption: &'static str,
    pub statements: [&'static str; 3],
    pub desired_sessions: &'static str,
    pub add_session: &'static str,
    pub remove_session: &'static str,
    pub hot: &'static str,
    pub epoch_limit: &'static str,
    pub surge: &'static str,
    pub controller_standby: &'static str,
    pub controller_stalled: &'static str,
    pub worker_starting: &'static str,
    pub worker_stopped: &'static str,
    pub waiting: &'static str,
    pub refusal: &'static str,
}

pub const RECONCILER: ReconcilerCopy = ReconcilerCopy {
    task: "Double the load to wake the third cell.",
    caption: "Each segment represents 10 runtimes. A full cell holds 60.",
    statements: [
        "Request more runtimes and the controller finds room for them.",
        "A hot cell keeps its runtimes but takes no new ones.",
        "Stall a controller, then wake it. The cell rejects its outdated instructions.",
    ],
    desired_sessions: "Runtimes",
    add_session: "Add 10 runtimes",
    remove_session: "Remove 10 runtimes",
    hot: "Hot",
    epoch_limit: "Reset to keep going.",
    surge: "Simulate surge",
    controller_standby: "standing by",
    controller_stalled: "stalled",
    worker_starting: "starting",
    worker_stopped: "stopped",
    waiting: "Waiting",
    refusal: "Refused: old epoch",
};

pub fn recon_stall(controller: &str) -> String {
    format!("Stall controller {controller}")
}
pub fn recon_controller(controller: &str) -> String {
    format!("Controller {controller}")
}
pub fn recon_controller_active(epoch: u32) -> String {
    format!("active, epoch {epoch}")
}
pub fn recon_lock(controller: &str) -> String {
    format!("Lock: {controller}")
}
pub fn recon_worker(id: u32) -> String {
    format!("Cell {id}")
}
pub fn recon_worker_running(sessions: u32) -> String {
    format!("{sessions} of {RECON_CAPACITY}")
}

/// Each of the six gauge segments holds a batch of ten runtimes.
pub const RECON_SEGMENTS: u32 = 6;
pub const RECON_CAPACITY: u32 = 60;
pub const RECON_BATCH: u32 = RECON_CAPACITY / RECON_SEGMENTS;
pub const RECON_INITIAL_DESIRED: u32 = 80;
pub const RECON_INITIAL_WORKERS: [(u32, bool); 3] = [(RECON_CAPACITY, true), (20, true), (0, false)];
pub const RECON_INITIAL_LOCK: &str = "A";
pub const RECON_INITIAL_EPOCH: u32 = 4;

// ---------------------------------------------------------------------------------------------
// Pages

pub const HOME_TITLE: &str = "Adi Patel, full-stack engineer";
pub const HOME_DESCRIPTION: &str = "Full-stack engineer at Wells Fargo in Charlotte, NC. I build products from interface to infrastructure, including Treno’s 14-app suite and Citadel Ops, with AI-assisted development.";
pub const HERO_ROLE: &str = "Full-stack engineer";
pub const HERO_INTRO: &str = "I design, build and run products from the interface to the cloud. I ship faster with an AI coding workflow that multiple teams have adopted.";

pub struct Highlight {
    pub title: &'static str,
    pub role: &'static str,
    pub summary: &'static str,
    pub result: &'static str,
    pub stack: &'static str,
    pub href: &'static str,
}

pub fn highlights() -> [Highlight; 4] {
    let dominos = row("dominos-backend");
    let treno = project("treno");
    let citadel = project("citadel-ops");
    [
        Highlight {
            title: row("wells-fargo").name,
            role: "Software Engineer III",
            summary: "In our expense compliance app, my matching system ",
            result: "cut false alerts by about 80%.",
            stack: "AngularJS, Java, Spring Boot, SQL Server",
            href: "#funnel",
        },
        Highlight {
            title: dominos.name,
            role: dominos.title,
            summary: "I built reporting services and shipped APIs for software used at ",
            result: "thousands of franchise locations.",
            stack: "Go, Gin, PostgreSQL, MongoDB",
            href: dominos.caption_link.href,
        },
        Highlight {
            title: treno.title,
            role: "In development",
            summary: "I’m building a 14-app suite where ",
            result: "teams and AI agents collaborate in real time.",
            stack: "Rust, TypeScript, PostgreSQL",
            href: treno.href,
        },
        Highlight {
            title: citadel.title,
            role: "In production",
            summary: "I cut cloud costs on my game automation platform by scaling from ",
            result: "5 to 60 runtimes per cell.",
            stack: "React, Go, PostgreSQL, Google Cloud",
            href: citadel.href,
        },
    ]
}

pub const WORKFLOW_TITLE: &str = "How I use AI";
pub const WORKFLOW_SUMMARY: &str = "I give coding agents written specs, run automated tests and review the changes. At Wells Fargo, other teams adopted my agent instructions and verification checks.";
pub const NOT_FOUND_PAGE_TITLE: &str = "Page not found - Adi Patel";
