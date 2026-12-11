fn main() {
    // Re-run this build script when the checked-out commit changes, otherwise
    // cargo caches the `cargo:rustc-env` below and the stamped commit goes stale
    // after a new commit (no crate file changes, so the crate is never
    // recompiled and the old hash stays baked into `crate::COMMIT`).
    watch_git();
    stamp_commit();
    stamp_version();
    ensure_console_dir();
    run_tauri_build();
}

/// Run tauri-build (ACL/capabilities generation plus the Windows resource:
/// icon, version info, application manifest).
///
/// The manifest is what makes Windows load ComCtl32 v6, and Tauri imports
/// `TaskDialogIndirect`, which only exists in v6. tauri-build 2.7.x embeds the
/// manifest with `cargo:rustc-link-arg-bins`, i.e. into the app binary alone, so
/// the `cargo test` lib unit-test exe gets none and Windows kills it at load
/// with `STATUS_ENTRYPOINT_NOT_FOUND` (0xc0000139) before the first test runs
/// (tauri-apps/tauri#13419). Nothing in this crate can supply it after the fact,
/// so on Windows the manifest is handed to the linker for *every* target here:
/// app binary, cdylib and test exe alike.
fn run_tauri_build() {
    if !windows_msvc() {
        tauri_build::build();
        return;
    }
    // `windows-app-manifest.xml` is a byte-for-byte copy of tauri-build 2.7.4's
    // `src/windows-app-manifest.xml`. Once the build dependency reaches 2.8 the
    // resource is linked into all targets upstream (tauri-apps/tauri#16320), and
    // both the file and the override below can be deleted.
    let manifest =
        std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("windows-app-manifest.xml");
    println!("cargo:rerun-if-changed={}", manifest.display());
    // Without this tauri-build embeds its own (bins-only) copy and the linker
    // refuses the second one with CVT1100 duplicate MANIFEST.
    let attributes = tauri_build::Attributes::new()
        .windows_attributes(tauri_build::WindowsAttributes::new_without_app_manifest());
    tauri_build::try_build(attributes).expect("failed to run tauri-build");
    // `rustc-link-arg` (not `-bins`) applies to every link step of this package,
    // so the test executable starts with the same manifest as the release app.
    println!("cargo:rustc-link-arg=/MANIFEST:EMBED");
    println!("cargo:rustc-link-arg=/MANIFESTINPUT:{}", manifest.display());
}

/// True for a Windows/MSVC *target*. Read from the environment, not `cfg`: a
/// build script is compiled for the host, so `cfg!(windows)` is wrong when
/// cross-compiling, and the MSVC-specific linker flags below are meaningless to
/// the GNU toolchain (which keeps tauri-build's own resource handling).
fn windows_msvc() -> bool {
    std::env::var("CARGO_CFG_TARGET_OS").as_deref() == Ok("windows")
        && std::env::var("CARGO_CFG_TARGET_ENV").as_deref() == Ok("msvc")
}

/// rust-embed lists `../../web/dist` at compile time and fails the whole crate
/// when the folder is missing, and that folder is a build artefact
/// (`.gitignore`: `web/dist/`). A fresh checkout — CI's included — has never
/// had it, so guarantee it exists before the derive macro runs: an empty
/// directory embeds nothing, and the shell then answers with its own
/// "console is missing" page (`static_files::console_missing`) instead of
/// failing to compile.
///
/// The directory is left empty on purpose rather than seeded with a
/// placeholder: a stub would be served as if it were the workbench, and
/// nothing — log, UI or test — would say that the bundle is missing.
fn ensure_console_dir() {
    let console = std::path::Path::new(env!("CARGO_MANIFEST_DIR")).join("../../web/dist");
    if console.exists() {
        return;
    }
    if let Err(err) = std::fs::create_dir_all(&console) {
        // Say so once, with the path: without this the next thing the operator
        // sees is rust-embed's "folder does not exist" pointing at the macro,
        // which looks like a code bug rather than an unwritable checkout.
        println!(
            "cargo:warning=cannot create the console bundle directory {}: {err}",
            console.display()
        );
    }
}

/// Re-run the build script on branch switches (`.git/HEAD`) and on commits to
/// the current branch (the ref `HEAD` points at), so the stamp stays current.
fn watch_git() {
    let Some(git_dir) = git_output(&["rev-parse", "--absolute-git-dir"]) else {
        return;
    };
    println!("cargo:rerun-if-changed={git_dir}/HEAD");
    if let Some(refname) = git_output(&["rev-parse", "--symbolic-full-name", "HEAD"]) {
        println!("cargo:rerun-if-changed={git_dir}/{refname}");
    }
}

/// Stamp the build commit so the UI can report the exact revision it came
/// from, instead of the uninformative `unknown`. A CI-provided
/// `AGENTBUDDY_COMMIT` wins; otherwise derive it from the working tree's
/// HEAD so a local build is always identifiable.
fn stamp_commit() {
    let commit = std::env::var("AGENTBUDDY_COMMIT")
        .ok()
        .map(|v| v.trim().to_string())
        .filter(|v| !v.is_empty())
        .or_else(git_commit)
        .unwrap_or_else(|| "unknown".to_string());
    println!("cargo:rustc-env=AGENTBUDDY_COMMIT={commit}");
}

fn git_commit() -> Option<String> {
    let output = std::process::Command::new("git")
        .args(["rev-parse", "--short=7", "HEAD"])
        .output()
        .ok()?;
    if !output.status.success() {
        return None;
    }
    let stdout = String::from_utf8(output.stdout).ok()?;
    let trimmed = stdout.trim();
    if trimmed.is_empty() {
        None
    } else {
        Some(trimmed.to_string())
    }
}

/// Stamp the build version so the UI reports the real release tag, not the
/// (often stale) `Cargo.toml` package version. A CI-provided `AGENTBUDDY_VERSION`
/// wins; otherwise derive it from the latest git tag (`git describe --tags
/// --abbrev=0`); `Cargo.toml`'s version is only a fallback when git or its tags
/// are unavailable (e.g. a shallow CI checkout with no tags fetched).
fn stamp_version() {
    let version = std::env::var("AGENTBUDDY_VERSION")
        .ok()
        .map(|v| strip_v(&v))
        .filter(|v| !v.is_empty())
        .or_else(git_version)
        .unwrap_or_else(|| env!("CARGO_PKG_VERSION").to_string());
    println!("cargo:rustc-env=AGENTBUDDY_VERSION={version}");
}

/// Latest tag name, with a leading `v`/`V` removed so the stamp keeps its single
/// `v` prefix from `app_version_stamp`.
fn git_version() -> Option<String> {
    git_output(&["describe", "--tags", "--abbrev=0"]).map(|tag| strip_v(&tag))
}

fn strip_v(value: &str) -> String {
    let trimmed = value.trim();
    trimmed
        .strip_prefix('v')
        .or_else(|| trimmed.strip_prefix('V'))
        .unwrap_or(trimmed)
        .to_string()
}

fn git_output(args: &[&str]) -> Option<String> {
    let output = std::process::Command::new("git").args(args).output().ok()?;
    if !output.status.success() {
        return None;
    }
    let value = String::from_utf8(output.stdout).ok()?.trim().to_string();
    if value.is_empty() {
        None
    } else {
        Some(value)
    }
}
