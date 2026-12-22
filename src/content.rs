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
    role: "Software engineer, backend and full-stack",
    city: "Charlotte",
    region: "NC",
    country: "US",
    location: "Charlotte, NC",
    email: "adipatel095@gmail.com",
    email_href: "mailto:adipatel095@gmail.com",
    summary: "I build production systems in Java and Spring Boot, Go, TypeScript and SQL. I work with AI coding agents under written instructions and verification, so software ships faster and stays reliable.",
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
pub const EXPLORE: &str = "Explore my work";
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

pub const HEADING_WORK: &str = "Work";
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
pub const RESUME_HERO_LABEL: &str = "Resume (PDF)";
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

pub const THEME_COLOR: &str = "#FFF3DA";
pub const SHARE_IMAGE_WIDTH: u32 = 1200;
pub const SHARE_IMAGE_HEIGHT: u32 = 630;
pub const SHARE_IMAGE_ALT: &str = "Adi Patel, software engineer. A sunset over Uptown Charlotte and a Blue Line train.";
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
        caption_link: Link { text: "See education", href: "#education" },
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
        id: "sel",
        name: "SEL",
        title: PROJECT_TITLE,
        dates_text: "Oct 2026 to now",
        dates_spoken: "October 2026 to now",
        start: "2026-10",
        end: None,
        group: Group::Projects,
        power_up_order: 7,
        caption_link: Link { text: PROJECT_LINK, href: "#sel" },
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

pub const SKILLS: [Skill; 36] = [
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
        used_in: &[("bootcamp", V), ("sel", V), ("citadel-ops", V), ("builds", V)],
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
        used_in: &[("wells-fargo", V), ("dominos-backend", A)],
    },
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
        used_in: &[("bootcamp", A), ("sel", V), ("builds", V)],
    },
    Skill { id: "express", name: "Express", group: "backend-frontend", sublabel: None, used_in: &[("bootcamp", V)] },
    Skill {
        id: "rest",
        name: "REST",
        group: "backend-frontend",
        sublabel: None,
        used_in: &[("wells-fargo", A), ("dominos-backend", V), ("sel", A), ("citadel-ops", A)],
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
        used_in: &[("bootcamp", V), ("sel", V), ("citadel-ops", V), ("builds", V)],
    },
    Skill {
        id: "react-native",
        name: "React Native",
        group: "backend-frontend",
        sublabel: None,
        used_in: &[("sel", V)],
    },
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
        used_in: &[("dominos-backend", V), ("bootcamp", V), ("citadel-ops", V)],
    },
    Skill { id: "mongodb", name: "MongoDB", group: "data-cloud", sublabel: None, used_in: &[("dominos-backend", V)] },
    Skill { id: "sqlite", name: "SQLite", group: "data-cloud", sublabel: None, used_in: &[("sel", V), ("builds", V)] },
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
    Skill { id: "mcp", name: "MCP", group: "ai-practices", sublabel: None, used_in: &[("sel", V), ("builds", V)] },
    Skill {
        id: "distributed-systems",
        name: "Distributed systems",
        group: "ai-practices",
        sublabel: None,
        used_in: &[("sel", A), ("citadel-ops", V)],
    },
    Skill {
        id: "ci-cd",
        name: "CI/CD",
        group: "ai-practices",
        sublabel: None,
        used_in: &[("sel", V), ("citadel-ops", A)],
    },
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
        used_in: &[("sel", V), ("citadel-ops", V), ("builds", V)],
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

pub const WORK_INTRO: &str = "Four pieces of my work at Wells Fargo, described in general terms.";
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
            "An AI coding agent is as reliable as the context it starts with and the checks its work must pass. I wrote both down so teams could reuse them.",
        ],
        outcome: "Adopted by multiple teams",
    },
];

// ---------------------------------------------------------------------------------------------
// Projects and their case studies

pub const PROJECTS_INTRO: &str = "Two systems I designed, built and run myself.";
pub const CASE_STUDY_LINK: &str = "Read the case study";

#[derive(Clone, Copy, PartialEq, Eq)]
pub enum Model {
    Sync,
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
    pub page_title: &'static str,
    pub description: &'static str,
    pub role: &'static str,
    pub stack: &'static str,
    pub sections: &'static [CaseSection],
}

pub const CASE_STUDY_BACK: Link = Link { text: "All projects", href: "/#projects" };
pub const FACT_LABELS: [&str; 3] = ["Role", "Stack", "Outcome"];
pub const BACK_TO_PORTFOLIO: Link = Link { text: "Back to the portfolio", href: "/" };

pub const PROJECTS: [Project; 2] = [
    Project {
        id: "sel",
        href: "/projects/sel/",
        title: "SEL",
        context: "Interview-prep app for iPhone, Mac and the web",
        problem: "SEL has to work on a phone with no connection and still agree with the laptop later. Every change is an event, and each device's state is a fold over its event log.",
        outcome: "One reducer on every device and the server",
        note: "Offline first. Devices converge after they sync.",
        model: Model::Sync,
        page_context: "Interview-prep app for iPhone, Mac and the web. Personal project.",
        page_title: "SEL, an offline-first learning app - Adi Patel",
        description: "An event-sourced, offline-first interview-prep app. Split two devices and watch their logs merge and replay.",
        role: "Design and build",
        stack: "TypeScript, React, Node.js, SQLite, MCP, OAuth 2.1 and PKCE. First version in React Native.",
        sections: &[
            CaseSection {
                id: "problem",
                title: "Problem",
                blocks: &[Block::Paragraph(
                    "SEL is an app for preparing for software engineering interviews. Each idea in its curriculum is a small game whose mechanic is the idea. It runs on a phone, a Mac and in a browser, often with no connection, and progress has to be the same on all of them.",
                )],
            },
            CaseSection {
                id: "approach",
                title: "Approach",
                blocks: &[
                    Block::Paragraph(
                        "Every change is an event. State is a pure fold over the event log. The phone, the Mac, a browser and the server all run the same reducer, so once they hold the same log they hold the same state.",
                    ),
                    Block::Paragraph(
                        "Each device appends to its own log and keeps working offline. When it syncs, it pushes the events the server has not seen, pulls the ones it has not seen, and merges. If an older event arrives, it replays the log from the start.",
                    ),
                ],
            },
            CaseSection {
                id: "decisions",
                title: "Decisions",
                blocks: &[Block::Unordered(&[
                    "Replay is deterministic. The reducer may use only the event and its timestamp, never the clock.",
                    "Events are extended, never repurposed, so an old log still replays.",
                    "An unknown or malformed event is skipped. It never stops a replay.",
                    "The server is small and self-hosted: Node.js with SQLite. It keeps the shared log and serves the app.",
                    "An LLM tutor runs mock interviews over MCP, authorized with OAuth 2.1 and PKCE. Its skill assessments come back as events, so they feed the same spaced-repetition schedule and readiness score as everything else.",
                ])],
            },
            // The Result section stays out until the owner writes it.
            CaseSection {
                id: "limits",
                title: "What the model leaves out",
                blocks: &[Block::Paragraph(
                    "The model uses a reducer with two event types and a streak. SEL's real reducer tracks mastery, spaced schedules and readiness.",
                )],
            },
        ],
    },
    Project {
        id: "citadel-ops",
        href: "/projects/citadel-ops/",
        title: "Citadel Ops",
        context: "Hosted automation platform on Go and Google Cloud",
        problem: "Citadel Ops runs long-lived automation sessions for an online strategy game on a fleet of cloud workers. Its control plane keeps what is running equal to what should be running.",
        outcome: "From 5 to 30 sessions per worker",
        note: "Desired-state reconciliation, capacity-aware placement, fenced writes.",
        model: Model::Reconciler,
        page_context: "Hosted automation platform. Personal project, Nov 2025 to now.",
        page_title: "Citadel Ops, a control plane on Google Cloud - Adi Patel",
        description: "Desired-state reconciliation, capacity-aware placement and epoch fencing, as a working model.",
        role: "Design, build and operations",
        stack: "Go, Gin, React, TypeScript, PostgreSQL, Google Cloud",
        sections: &[
            CaseSection {
                id: "problem",
                title: "Problem",
                blocks: &[Block::Paragraph(
                    "Citadel Ops is a hosted platform that runs long-lived automation sessions for an online strategy game. This page is about the infrastructure under it. Sessions run around the clock on a fleet of cloud workers. The platform has to place them, keep them running, and stay correct while it is being deployed.",
                )],
            },
            CaseSection {
                id: "approach",
                title: "Approach",
                blocks: &[Block::Paragraph(
                    "A control plane in Go and Gin on Cloud Run stores the desired state. A fleet of Compute Engine workers runs the sessions. A reconciler compares what should be running with what is, and closes the gap. PostgreSQL holds the state, and a React and TypeScript portal sits in front.",
                )],
            },
            CaseSection {
                id: "decisions",
                title: "Decisions",
                blocks: &[Block::Unordered(&[
                    CITADEL_DESIRED_STATE,
                    "PostgreSQL advisory locks serialize the work, and an epoch number fences out a stale writer. A controller that stalled cannot act on old information.",
                    "Placement is capacity-aware. Slots are counted, and CPU and heap load guards keep new sessions off a worker that is running hot. A new worker starts only when the slots run out.",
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
                    "About 4,800 commits and more than 10 staged releases. Density went from 5 to 30 sessions per worker, which cut cloud cost. The platform has been through two security audits.",
                )],
            },
            CaseSection {
                id: "limits",
                title: "What the model leaves out",
                blocks: &[Block::Paragraph(
                    "The model has 3 workers with 6 slots each, and reduces locking and fencing to one lock and one epoch. No hostnames, customer data or secrets appear anywhere on this site.",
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
    pub tests: Option<&'static str>,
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

pub const FEATURE_INTRO: &str = "A strategy game, a customized open-source tool and four personal apps.";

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
        body: "A 3D strategy game set on a feudal hex map. A Rust simulation decides the outcome of each move. The TypeScript client draws the board in the browser with WebGL, and agents run the 3D asset pipeline.",
        credit: None,
    },
    Feature {
        id: "threadpilot",
        title: "ThreadPilot",
        context: "An agent-first customization of T3 Code",
        body: "I wanted to steer agents while they worked, even away from my desk. I adapted T3 Code so I can give a persistent assistant new instructions by voice, bring agents together in panel chats and pick up the conversation on my iPhone.",
        credit: Some(threadpilot_credit),
    },
];

pub const BUILDS: [Build; 4] = [
    Build {
        id: "ledger",
        name: "Ledger",
        context: "Budgeting and planning app for iPhone and Mac",
        status: Some(("In use", true)),
        started: Some("Nov 5, 2026"),
        tests: Some("299"),
        what_it_does: "A budgeting and long-range planning app. It syncs with a small server on my own Mac, and the data stays on my devices. LEA, its assistant, takes requests by voice or text.",
        how_its_built: &[
            confirm(
                "A SwiftUI app over a Swift package of pure logic, a React web app, and a Node.js and SQLite server.",
            ),
            "Speech is transcribed on the Mac with Whisper, then a language model proposes a list of changes. Investment research and orders go through a brokerage's official agent connection over OAuth and MCP, and every order needs a broker preview and my explicit confirmation.",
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
        tests: Some("44"),
        what_it_does: "A dashboard on my own machine that adds up token usage from Codex, Claude Code and Cursor sessions and estimates what the same usage would cost at API prices.",
        how_its_built: &[confirm(
            "One Go binary with the web frontend embedded, running as a macOS service. It reads recorded token counters and never changes a session file. Parsed files are cached by identity, size and modification time: on my machine a repeat read of about 4.8 GB of session history went from 7.66 s to 0.099 s.",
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
        context: "Personal browser for macOS that agents can drive",
        status: Some(("In progress", false)),
        started: Some("Nov 21, 2026"),
        tests: Some("51"),
        what_it_does: "A browser for my own use that AI agents can control. It runs a pinned Chromium-based browser on its own profile, tuned for low memory use, and imports from the local Chrome profile.",
        how_its_built: &[confirm(
            "One command-line tool in TypeScript. Agents reach the browser through the Chrome DevTools Protocol on loopback and through an MCP server. Phase 1 is being built from a settled specification, one reviewed work package at a time.",
        )],
        one_idea: "The control endpoint is trusted only if it is exactly what was asked for: a browser socket on loopback, on the expected port, with no credentials, query or fragment.",
        stack: &["TypeScript", "Node.js", "Chrome DevTools Protocol", "MCP"],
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
        tests: Some("55"),
        what_it_does: "The skills and the standing workflow rule that my coding agents load, kept in one repository so every machine has the same set. The rule fixes the stages for significant work: brief, design, requirement specification, work packages, build and acceptance check.",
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
pub const BUILD_FACT_TESTS: &str = "Tests";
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
    let measured = format!("Start dates and test counts were measured in each repository on {MEASURED_DISPLAY}.");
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
// Model copy rendered in the resting figures. The client keeps its own copy in
// `web/ts/content/models/`; `tests/content.rs` checks that the two agree.

pub struct SyncCopy {
    pub task: &'static str,
    pub caption: &'static str,
    pub statements: [&'static str; 3],
    pub phone: &'static str,
    pub laptop: &'static str,
    pub server: &'static str,
    pub online: &'static str,
    pub streak: &'static str,
    pub solve: &'static str,
    pub miss: &'static str,
    pub log: &'static str,
    pub offline: &'static str,
    pub replayed: &'static str,
    pub full: &'static str,
}

pub const SYNC: SyncCopy = SyncCopy {
    task: "Take the phone offline, tap on both devices, then bring it back.",
    caption: "A two-event reducer. SEL's real reducer tracks mastery, schedules and readiness.",
    statements: [
        "Offline, a device keeps working from its own log.",
        "After a sync, both devices hold the same log and show the same streak.",
        "An older event arriving late causes a replay, not a patch.",
    ],
    phone: "Phone",
    laptop: "Laptop",
    server: "Server",
    online: "Online",
    streak: "Streak",
    solve: "Solve",
    miss: "Miss",
    log: "Log",
    offline: "offline",
    replayed: "replayed",
    full: "Log full at 12 events. Reset to keep going.",
};

/// The resting log: (time, type, device, sequence on the server).
pub const SYNC_INITIAL_EVENTS: [(u32, &str, &str, u32); 2] = [(1, "solve", "phone", 1), (2, "solve", "laptop", 2)];
pub const SYNC_INITIAL_STREAK: u32 = 2;

pub struct ReconcilerCopy {
    pub task: &'static str,
    pub caption: &'static str,
    pub statements: [&'static str; 3],
    pub desired_sessions: &'static str,
    pub add_session: &'static str,
    pub remove_session: &'static str,
    pub hot: &'static str,
    pub epoch_limit: &'static str,
    pub desired: &'static str,
    pub sessions: &'static str,
    pub controller_standby: &'static str,
    pub controller_stalled: &'static str,
    pub worker_starting: &'static str,
    pub worker_stopped: &'static str,
    pub waiting: &'static str,
    pub refusal: &'static str,
}

pub const RECONCILER: ReconcilerCopy = ReconcilerCopy {
    task: "Add sessions, mark a worker hot, then stall the controller.",
    caption: "Capacity simplified to 6 slots and 3 workers.",
    statements: [
        "You set the number. The controller works out the steps.",
        "A worker running hot gets no new sessions, even with free slots.",
        "A controller that stalled wakes with an old epoch, and the worker refuses it.",
    ],
    desired_sessions: "Desired sessions",
    add_session: "Add a session",
    remove_session: "Remove a session",
    hot: "Hot",
    epoch_limit: "Reset to keep going.",
    desired: "Desired",
    sessions: "sessions",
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
    format!("Worker {id}")
}
pub fn recon_worker_running(sessions: u32) -> String {
    format!("running, {sessions} of 6")
}

/// The resting reconciler: desired sessions, (sessions, running) per worker, lock and epoch.
pub const RECON_INITIAL_DESIRED: u32 = 8;
pub const RECON_INITIAL_WORKERS: [(u32, bool); 3] = [(6, true), (2, true), (0, false)];
pub const RECON_INITIAL_LOCK: &str = "A";
pub const RECON_INITIAL_EPOCH: u32 = 4;
pub const RECON_SLOTS: u32 = 6;

// ---------------------------------------------------------------------------------------------
// Pages

pub const HOME_TITLE: &str = "Adi Patel, software engineer";
pub const HOME_DESCRIPTION: &str = "Backend and full-stack software engineer in Charlotte, NC. Working models of systems I've built: pipelines, matching, offline sync and control planes.";
pub const NOT_FOUND_PAGE_TITLE: &str = "Page not found - Adi Patel";
