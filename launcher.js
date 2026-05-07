#!/usr/bin/env node
'use strict';

const { spawn } = require('child_process');
const readline  = require('readline');
const fs        = require('fs');
const path      = require('path');

// ── ANSI colours ────────────────────────────────────────────────────────────
const R     = '\x1b[0m';
const BOLD  = '\x1b[1m';
const DIM   = '\x1b[2m';
const GREEN = '\x1b[32m';
const YELLOW= '\x1b[33m';
const RED   = '\x1b[31m';
const CYAN  = '\x1b[36m';
const GRAY  = '\x1b[90m';
const WHITE = '\x1b[97m';

const SAVED_DIR = path.join(__dirname, 'saved');

// ── helpers ──────────────────────────────────────────────────────────────────
function clear() { process.stdout.write('\x1Bc'); }

function ts() {
    return new Date().toTimeString().slice(0, 8);
}

function logLine(text, color = WHITE) {
    process.stdout.write(`${GRAY}[${ts()}]${R} ${color}${text}${R}\n`);
}

function moveFileSafe(src, dest) {
    try {
        fs.renameSync(src, dest);
        return;
    } catch (error) {
        // EXDEV occurs when moving between different drives (e.g., E: -> S:).
        if (error && error.code === 'EXDEV') {
            fs.copyFileSync(src, dest);
            fs.unlinkSync(src);
            return;
        }
        throw error;
    }
}

function savedCount() {
    try {
        return fs.readdirSync(SAVED_DIR).filter(f => f.endsWith('.cs')).length;
    } catch { return 0; }
}

function latestValues() {
    try {
        const files = fs.readdirSync(SAVED_DIR)
            .filter(f => f.startsWith('values_') && f.endsWith('.txt'))
            .sort();
        return files.length ? files[files.length - 1] : null;
    } catch { return null; }
}

function latestDump() {
    try {
        const files = fs.readdirSync(SAVED_DIR)
            .filter(f => f.endsWith('.cs'))
            .sort();
        return files.length ? files[files.length - 1] : null;
    } catch { return null; }
}

// ── banner ───────────────────────────────────────────────────────────────────
function drawHeader() {
    console.log(`${BOLD}${CYAN}╔══════════════════════════════════════════╗${R}`);
    console.log(`${BOLD}${CYAN}║${R}    ${BOLD}${WHITE}PG3D  IL2CPP  Dumper  Launcher${R}         ${BOLD}${CYAN}║${R}`);
    console.log(`${BOLD}${CYAN}║${R}    ${DIM}frida-il2cpp-bridge  v0.9.0${R}              ${BOLD}${CYAN}║${R}`);
    console.log(`${BOLD}${CYAN}╚══════════════════════════════════════════╝${R}`);
    console.log();
}

// ── menu ─────────────────────────────────────────────────────────────────────
function drawMenu() {
    clear();
    drawHeader();

    const cnt    = savedCount();
    const latest = latestDump();

    console.log(`  ${GRAY}Target  :${R} Pixel Gun 3D.exe`);
    console.log(`  ${GRAY}Saved   :${R} ${cnt} dump(s)${latest ? `  ${DIM}(latest: ${latest})${R}` : ''}`);
    console.log(`  ${GRAY}Out dir :${R} ./saved/`);
    console.log();
    const lv = latestValues();
    if (lv) console.log(`  ${GRAY}Values  :${R} ${DIM}(latest: ${lv})${R}`);
    console.log();
    console.log(`  ${BOLD}[1]${R}  Start dump`);
    console.log(`  ${BOLD}[2]${R}  Read in-game values`);
    console.log(`  ${BOLD}[3]${R}  Open saved folder`);
    console.log(`  ${BOLD}[4]${R}  Exit`);
    console.log();
    process.stdout.write(`  ${BOLD}>${R} `);
}

// ── wait for Enter after dump finishes ───────────────────────────────────────
function waitEnter(callback) {
    const rl = readline.createInterface({ input: process.stdin, terminal: false });
    process.stdout.write(`\n  ${DIM}Press Enter to return to menu...${R} `);
    rl.once('line', () => { rl.close(); callback(); });
}

// ── run dump ─────────────────────────────────────────────────────────────────
function startDump() {
    clear();
    drawHeader();
    console.log(`  ${GREEN}● Starting dump — attach Frida to Pixel Gun 3D.exe${R}`);
    console.log(`${CYAN}${'─'.repeat(46)}${R}\n`);

    // Ensure ./saved exists before frida writes there
    if (!fs.existsSync(SAVED_DIR)) fs.mkdirSync(SAVED_DIR, { recursive: true });

    const proc = spawn(
        'frida -n "Pixel Gun 3D.exe" -l ./src/main.ts -q',
        [],
        { shell: true, cwd: __dirname }
    );

    proc.stdout.on('data', buf => {
        buf.toString().split('\n').filter(l => l.trim()).forEach(line => {
            const col = line.includes('Dump completed')  ? GREEN
                      : line.includes('Dumping')         ? CYAN
                      : line.includes('[!]') || line.includes('Error') ? RED
                      : line.includes('warn') || line.includes('not found') ? YELLOW
                      : WHITE;
            logLine(line, col);
        });
    });

    proc.stderr.on('data', buf => {
        buf.toString().split('\n').filter(l => l.trim()).forEach(line => {
            logLine(line, YELLOW);
        });
    });

    proc.on('error', err => {
        logLine(`Failed to launch frida: ${err.message}`, RED);
        logLine(`Make sure frida-tools are installed: pip install frida-tools`, YELLOW);
        waitEnter(main);
    });

    proc.on('close', code => {
        console.log();
        if (code === 0) {
            logLine('Process exited cleanly.', GREEN);
        } else if (code !== null) {
            logLine(`Process exited with code ${code}.`, YELLOW);
        }
        // Move temp dump file to saved/ with timestamp
        // frida-fs resolves paths relative to the target process CWD (game folder)
        const gameDir = path.join('E:\\SteamLibrary\\steamapps\\common\\Pixel Gun 3D PC Edition');
        const tmpFile = path.join(gameDir, 'frida_dump.cs');
        const tmpLocal = path.join(__dirname, 'frida_dump.cs');
        if (fs.existsSync(tmpFile) || fs.existsSync(tmpLocal)) {
            try {
                const src = fs.existsSync(tmpFile) ? tmpFile : tmpLocal;
                if (!fs.existsSync(SAVED_DIR)) fs.mkdirSync(SAVED_DIR, { recursive: true });
                const now = new Date();
                const pad = n => String(n).padStart(2, '0');
                const stamp = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
                const dest = path.join(SAVED_DIR, `dump_${stamp}.cs`);
                moveFileSafe(src, dest);
                logLine(`Saved to: ${dest}`, GREEN);
            } catch (error) {
                const msg = error && error.message ? error.message : String(error);
                logLine(`Failed to move dump to saved/: ${msg}`, RED);
            }
        } else {
            logLine('Dump file not found in game folder or project root.', YELLOW);
        }
        waitEnter(main);
    });
}

// ── read in-game values ──────────────────────────────────────────────────────
function startReader() {
    clear();
    drawHeader();
    console.log(`  ${GREEN}● Attaching Frida to Pixel Gun 3D.exe to read player values${R}`);
    console.log(`  ${YELLOW}  Make sure you are inside a match before running this.${R}`);
    console.log(`${CYAN}${'─'.repeat(46)}${R}\n`);

    const proc = spawn(
        'frida -n "Pixel Gun 3D.exe" -l ./src/reader.ts -q',
        [],
        { shell: true, cwd: __dirname }
    );

    proc.stdout.on('data', buf => {
        buf.toString().split('\n').filter(l => l.trim()).forEach(line => {
            const col = line.startsWith('[+]')          ? GREEN
                      : line.startsWith('[!]')          ? RED
                      : line.startsWith('[reader]')     ? YELLOW
                      : line.includes('===')            ? CYAN
                      : WHITE;
            logLine(line, col);
        });
    });

    proc.stderr.on('data', buf => {
        buf.toString().split('\n').filter(l => l.trim()).forEach(line => {
            logLine(line, YELLOW);
        });
    });

    proc.on('error', err => {
        logLine(`Failed to launch frida: ${err.message}`, RED);
        waitEnter(main);
    });

    proc.on('close', () => {
        console.log();
        const valFile = path.join(__dirname, 'pg3d_values.txt');
        if (fs.existsSync(valFile)) {
            // Display the contents
            try {
                const content = fs.readFileSync(valFile, 'utf8');
                logLine('─'.repeat(44), CYAN);
                content.split('\n').filter(l => l.trim()).forEach(l => logLine(l, WHITE));
                logLine('─'.repeat(44), CYAN);
            } catch (_) {}
            // Save a timestamped copy to saved/
            try {
                if (!fs.existsSync(SAVED_DIR)) fs.mkdirSync(SAVED_DIR, { recursive: true });
                const now = new Date();
                const pad = n => String(n).padStart(2, '0');
                const stamp = `${now.getFullYear()}-${pad(now.getMonth()+1)}-${pad(now.getDate())}_${pad(now.getHours())}-${pad(now.getMinutes())}-${pad(now.getSeconds())}`;
                const dest = path.join(SAVED_DIR, `values_${stamp}.txt`);
                moveFileSafe(valFile, dest);
                logLine(`Saved to: ${dest}`, GREEN);
            } catch (err) {
                logLine(`Failed to save values: ${err.message || err}`, RED);
            }
        } else {
            logLine('pg3d_values.txt not found — script may have failed.', YELLOW);
        }
        waitEnter(main);
    });
}

// ── open folder ──────────────────────────────────────────────────────────────
function openSavedFolder() {
    if (!fs.existsSync(SAVED_DIR)) fs.mkdirSync(SAVED_DIR, { recursive: true });
    spawn('explorer', [SAVED_DIR], { shell: true, detached: true, stdio: 'ignore' }).unref();
    main();
}

// ── main loop ─────────────────────────────────────────────────────────────────
function main() {
    drawMenu();
    const rl = readline.createInterface({ input: process.stdin, terminal: false });
    rl.once('line', input => {
        rl.close();
        switch (input.trim()) {
            case '1': startDump();       break;
            case '2': startReader();     break;
            case '3': openSavedFolder(); break;
            case '4': clear(); process.exit(0);
            default:  main();
        }
    });
}

main();
