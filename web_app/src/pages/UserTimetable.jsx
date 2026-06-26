import React, { useState, useEffect } from 'react';
import { timetableService, hallService, courseService, miscService, bookingService, userService } from '../services/firestore';
import { authService } from '../services/auth';
import { useNavigate } from 'react-router-dom';
import {
    FaFilter, FaCheckCircle, FaExclamationTriangle, FaCalendarAlt,
    FaDownload, FaMapMarkerAlt, FaSpinner, FaSearch, FaSave,
    FaUser, FaEnvelope, FaUserTag, FaBuilding, FaUserGraduate,
    FaInfoCircle, FaVideo, FaTimes, FaChevronLeft, FaChevronRight, FaSync,
    FaArrowLeft, FaSchool
} from 'react-icons/fa';
import jsPDF from 'jspdf';
import autoTable from 'jspdf-autotable';
import html2canvas from 'html2canvas';
import logo from '../assets/logo.png';

/* ─── Design Tokens (mirrors mobile THEME) ─────────────────────── */
const T = {
    primary:        '#8B1538',
    secondary:      '#D4AF37',
    background:     '#0f0f0f',
    surface:        '#1a1a1a',
    surfaceEl:      '#222222',
    gridLine:       'rgba(255,255,255,0.07)',
    dayHeaderBg:    'rgba(212,175,55,0.12)',
    text:           '#ffffff',
    textMuted:      '#666',
    textDim:        '#999',
    border:         'rgba(212,175,55,0.2)',
    danger:         '#e74c3c',
    online:         '#e38305',
    makeup:         '#27AE60',
};

/* ─── Grid Constants ────────────────────────────────────────────── */
const START_HOUR   = 8;
const END_HOUR     = 21;
const HOUR_HEIGHT  = 60; // px per minute
const DAY_START_MIN = START_HOUR * 60;
const DAYS = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];

const timeSlots = [];
for (let h = START_HOUR; h <= END_HOUR; h++) timeSlots.push(`${String(h).padStart(2,'0')}:00`);

const timeToMinutes = (t) => {
    if (!t) return 0;
    const [h, m] = t.split(':').map(Number);
    return h * 60 + (m || 0);
};

/* ─── Inline Styles ─────────────────────────────────────────────── */
const css = `
@import url('https://fonts.googleapis.com/css2?family=Outfit:wght@400;500;600;700;800&display=swap');

*, *::before, *::after { box-sizing: border-box; margin: 0; padding: 0; }

:root {
    --primary: #8B1538;
    --secondary: #D4AF37;
    --bg: #0f0f0f;
    --surface: #1a1a1a;
    --surface-el: #222;
    --text: #ffffff;
    --text-muted: #666;
    --text-dim: #999;
    --border: rgba(212,175,55,0.2);
    --danger: #e74c3c;
    --online: #e38305;
    --makeup: #27AE60;
}

.tt-root {
    font-family: 'Outfit', sans-serif;
    background: var(--bg);
    color: var(--text);
    min-height: 100vh;
    display: flex;
    flex-direction: column;
}

/* ── Header ── */
.tt-header {
    background: linear-gradient(135deg, #6e0f2a 0%, #3d0616 100%);
    border-bottom: 1px solid var(--border);
    padding: 16px 20px 14px;
    display: flex;
    align-items: center;
    gap: 14px;
    flex-wrap: wrap;
    position: sticky;
    top: 0;
    z-index: 200;
}
.tt-header-logo {
    height: 44px;
    width: auto;
    object-fit: contain;
}
.tt-header-info { flex: 1; min-width: 0; }
.tt-header-title {
    font-size: 1.25rem;
    font-weight: 800;
    color: var(--secondary);
    letter-spacing: 0.3px;
    white-space: nowrap;
    overflow: hidden;
    text-overflow: ellipsis;
}
.tt-header-sub { font-size: 0.75rem; color: var(--text-dim); margin-top: 1px; }
.tt-header-actions { display: flex; gap: 8px; align-items: center; flex-shrink: 0; }
.tt-icon-btn {
    width: 36px; height: 36px;
    border-radius: 50%;
    background: rgba(255,255,255,0.08);
    border: 1px solid var(--border);
    color: var(--secondary);
    display: flex; align-items: center; justify-content: center;
    cursor: pointer;
    transition: background 0.2s;
}
.tt-icon-btn:hover { background: rgba(212,175,55,0.18); }

/* ── Search bar ── */
.tt-search-wrap {
    padding: 10px 14px;
    background: var(--surface);
    border-bottom: 1px solid rgba(255,255,255,0.05);
}
.tt-search-inner {
    display: flex; align-items: center; gap: 8px;
    background: rgba(0,0,0,0.35);
    border: 1px solid var(--border);
    border-radius: 10px;
    padding: 0 12px;
    height: 40px;
}
.tt-search-inner input {
    flex: 1; background: none; border: none; outline: none;
    color: var(--text); font-size: 0.9rem; font-family: inherit;
}
.tt-search-inner input::placeholder { color: rgba(212,175,55,0.4); }
.tt-search-clear { cursor: pointer; color: var(--secondary); }

/* ── Chips ── */
.tt-chips-bar {
    display: flex; align-items: center; gap: 6px;
    padding: 8px 14px;
    background: var(--surface);
    border-bottom: 1px solid rgba(255,255,255,0.05);
    overflow-x: auto;
    scrollbar-width: none;
}
.tt-chips-bar::-webkit-scrollbar { display: none; }
.tt-chip {
    display: flex; align-items: center; gap: 4px;
    padding: 5px 10px;
    border-radius: 20px;
    background: var(--primary);
    border: 1px solid rgba(212,175,55,0.4);
    font-size: 0.72rem; font-weight: 700; color: #fff;
    cursor: pointer;
    white-space: nowrap;
    transition: opacity 0.2s;
}
.tt-chip:hover { opacity: 0.8; }
.tt-chips-placeholder { color: var(--text-muted); font-size: 0.8rem; font-style: italic; }

/* ── Dropdown ── */
.tt-dropdown {
    position: absolute;
    top: 100%; left: 0; right: 0;
    z-index: 999;
    background: var(--surface-el);
    border-radius: 12px;
    border: 1px solid var(--border);
    box-shadow: 0 12px 40px rgba(0,0,0,0.6);
    overflow: hidden;
    margin-top: 6px;
}
.tt-dropdown-header {
    display: flex; justify-content: space-between; align-items: center;
    padding: 12px 16px;
    border-bottom: 1px solid rgba(255,255,255,0.08);
}
.tt-dropdown-header span { font-weight: 700; color: var(--secondary); font-size: 0.85rem; }
.tt-dropdown-done { color: var(--secondary); font-weight: 700; font-size: 0.85rem; cursor: pointer; }
.tt-dropdown-list { max-height: 320px; overflow-y: auto; }
.tt-dropdown-item {
    display: flex; align-items: center; justify-content: space-between;
    padding: 11px 16px;
    border-bottom: 1px solid rgba(255,255,255,0.05);
    cursor: pointer;
    transition: background 0.15s;
}
.tt-dropdown-item:hover { background: rgba(255,255,255,0.05); }
.tt-dropdown-code { font-weight: 700; color: var(--text); font-size: 0.9rem; }
.tt-dropdown-name { color: var(--text-dim); font-size: 0.78rem; margin-top: 2px; }
.tt-dept-badge {
    display: inline-block; padding: 2px 6px;
    background: rgba(212,175,55,0.15); border-radius: 4px;
    font-size: 0.68rem; font-weight: 700; color: var(--secondary);
    margin-left: 6px;
}
.tt-dropdown-check { color: var(--secondary); flex-shrink: 0; margin-left: 8px; }
.tt-dropdown-empty { padding: 24px; text-align: center; color: var(--text-muted); font-style: italic; font-size: 0.85rem; }

/* ── Main layout ── */
.tt-body {
    display: flex;
    flex: 1;
    gap: 0;
    min-height: 0;
}

/* ── Left panel (course selection sidebar) ── */
.tt-left {
    width: 280px;
    flex-shrink: 0;
    background: var(--surface);
    border-right: 1px solid rgba(255,255,255,0.05);
    display: flex;
    flex-direction: column;
    overflow: hidden;
}
.tt-left-inner {
    flex: 1;
    overflow-y: auto;
    padding: 14px;
    scrollbar-width: thin;
    scrollbar-color: rgba(212,175,55,0.2) transparent;
}
.tt-left-inner::-webkit-scrollbar { width: 4px; }
.tt-left-inner::-webkit-scrollbar-thumb { background: rgba(212,175,55,0.2); border-radius: 2px; }

.tt-section-label {
    font-size: 0.7rem; font-weight: 700; color: var(--secondary);
    text-transform: uppercase; letter-spacing: 1px;
    margin-bottom: 10px;
    display: flex; align-items: center; gap: 6px;
}

/* Dept filter */
.tt-select {
    width: 100%;
    padding: 10px 12px;
    border-radius: 10px;
    border: 1px solid var(--border);
    background: rgba(0,0,0,0.35);
    color: var(--text);
    font-family: inherit;
    font-size: 0.85rem;
    outline: none;
    cursor: pointer;
    margin-bottom: 14px;
}
.tt-select option { background: #222; }

/* Summary box */
.tt-summary {
    background: rgba(212,175,55,0.1);
    border: 1px solid var(--border);
    border-radius: 12px;
    padding: 12px 14px;
    margin-bottom: 14px;
}
.tt-summary-count {
    font-size: 1.5rem; font-weight: 800; color: var(--text);
}
.tt-summary-label { font-size: 0.75rem; color: var(--text-dim); }

/* Conflict box */
.tt-conflict {
    background: rgba(231,76,60,0.1);
    border: 1px solid var(--danger);
    border-radius: 10px;
    padding: 10px 12px;
    margin-bottom: 14px;
    font-size: 0.78rem;
    color: #ff9a9a;
}
.tt-conflict strong { color: var(--danger); display: block; margin-bottom: 6px; font-size: 0.82rem; }

/* Course list */
.tt-course-list { display: flex; flex-direction: column; gap: 6px; }
.tt-course-card {
    padding: 10px 12px;
    border-radius: 10px;
    border: 1px solid rgba(255,255,255,0.08);
    background: rgba(255,255,255,0.03);
    cursor: pointer;
    transition: all 0.18s;
    display: flex; align-items: center; gap: 8px;
}
.tt-course-card:hover { background: rgba(255,255,255,0.06); }
.tt-course-card.selected {
    background: rgba(212,175,55,0.12);
    border-color: var(--secondary);
}
.tt-course-code { font-weight: 700; color: var(--secondary); font-size: 0.8rem; }
.tt-course-name { font-size: 0.78rem; color: var(--text-dim); margin-top: 1px; }
.tt-check-icon { color: var(--secondary); flex-shrink: 0; }

/* ── Right panel (grid) ── */
.tt-right {
    flex: 1;
    display: flex;
    flex-direction: column;
    min-width: 0;
    overflow: hidden;
}

/* Action bar */
.tt-action-bar {
    display: flex; align-items: center; justify-content: space-between;
    padding: 12px 16px;
    background: var(--surface);
    border-bottom: 1px solid rgba(255,255,255,0.05);
    gap: 10px;
    flex-wrap: wrap;
}
.tt-action-title {
    font-size: 0.95rem; font-weight: 700; color: var(--text);
    display: flex; align-items: center; gap: 8px;
}
.tt-action-title svg { color: var(--secondary); }
.tt-action-btns { display: flex; gap: 8px; align-items: center; }

.tt-btn {
    display: flex; align-items: center; gap: 7px;
    padding: 9px 16px;
    border-radius: 10px;
    font-family: inherit; font-size: 0.82rem; font-weight: 700;
    cursor: pointer; border: none;
    transition: opacity 0.2s, transform 0.15s;
}
.tt-btn:hover { opacity: 0.88; transform: translateY(-1px); }
.tt-btn:disabled { opacity: 0.5; cursor: not-allowed; transform: none; }
.tt-btn-save {
    background: rgba(255,255,255,0.07);
    border: 1px solid rgba(212,175,55,0.3);
    color: var(--secondary);
}
.tt-btn-download {
    background: linear-gradient(135deg, var(--secondary) 0%, var(--primary) 100%);
    color: #fff;
    box-shadow: 0 4px 14px rgba(212,175,55,0.25);
    position: relative;
}

/* Download dropdown */
.tt-dl-menu {
    position: absolute;
    top: calc(100% + 8px); right: 0;
    width: 240px;
    background: var(--surface-el);
    border: 1px solid var(--border);
    border-radius: 12px;
    box-shadow: 0 12px 40px rgba(0,0,0,0.5);
    z-index: 1000;
    overflow: hidden;
}
.tt-dl-item {
    display: flex; align-items: center; gap: 10px;
    padding: 13px 16px;
    cursor: pointer;
    border: none; background: none;
    color: var(--text); font-family: inherit; font-size: 0.85rem;
    width: 100%; text-align: left;
    transition: background 0.15s;
    border-bottom: 1px solid rgba(255,255,255,0.05);
}
.tt-dl-item:last-child { border-bottom: none; }
.tt-dl-item:hover { background: rgba(212,175,55,0.08); }
.tt-dl-item svg { color: var(--secondary); flex-shrink: 0; }
.tt-dl-item-sub { font-size: 0.72rem; color: var(--text-muted); margin-top: 2px; }

/* ── Timetable grid ── */
.tt-grid-scroll {
    flex: 1;
    overflow: auto;
    scrollbar-width: thin;
    scrollbar-color: rgba(212,175,55,0.15) transparent;
}
.tt-grid-scroll::-webkit-scrollbar { width: 6px; height: 6px; }
.tt-grid-scroll::-webkit-scrollbar-thumb { background: rgba(212,175,55,0.15); border-radius: 3px; }

.tt-grid {
    display: flex;
    min-width: max-content;
}

/* Time gutter */
.tt-time-gutter {
    width: 50px; flex-shrink: 0;
    background: rgba(0,0,0,0.35);
    border-right: 1px solid rgba(212,175,55,0.15);
    padding-top: 38px;
    position: sticky; left: 0; z-index: 10;
}
.tt-time-cell {
    height: 60px;
    display: flex; align-items: flex-start; justify-content: center;
    padding-top: 5px;
    font-size: 0.65rem; font-weight: 600;
    color: var(--text-muted);
    border-bottom: 1px solid rgba(255,255,255,0.03);
}

/* Day columns */
.tt-days { display: flex; flex: 1; }
.tt-day-col {
    flex: 0 0 auto;
    width: 130px;
    border-right: 1px solid rgba(255,255,255,0.05);
    position: relative;
}
@media (max-width: 900px) { .tt-day-col { width: 110px; } }
@media (max-width: 600px) { .tt-day-col { width: 88px; } }

.tt-day-header {
    height: 38px;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    background: var(--dayHeaderBg, rgba(212,175,55,0.12));
    border-bottom: 1px solid rgba(212,175,55,0.15);
    font-size: 0.7rem; font-weight: 700;
    color: var(--text-muted);
    letter-spacing: 1px;
    position: sticky; top: 0; z-index: 5;
    gap: 2px;
}
.tt-day-header.today { background: rgba(212,175,55,0.25); border-bottom-color: var(--secondary); }
.tt-day-header.today .tt-dh-name { color: var(--secondary); }
.tt-today-dot { width: 5px; height: 5px; border-radius: 50%; background: var(--secondary); }

.tt-day-content { position: relative; height: 780px; /* (END-START)*60 */ }
.tt-hour-row {
    height: 60px;
    border-bottom: 1px solid rgba(255,255,255,0.04);
}
.tt-hour-row:nth-child(even) { background: rgba(255,255,255,0.01); }

/* Now line */
.tt-now-line {
    position: absolute; left: 0; right: 0; height: 1.5px;
    background: #ff6b6b; z-index: 8;
    pointer-events: none;
}
.tt-now-dot {
    width: 8px; height: 8px; border-radius: 50%;
    background: #ff6b6b;
    position: absolute; left: -4px; top: -3.5px;
}

/* Lecture blocks */
.tt-lecture {
    position: absolute;
    left: 2px; right: 2px;
    border-radius: 6px;
    overflow: hidden;
    border-width: 1px; border-style: solid;
    z-index: 5;
    cursor: pointer;
    display: flex; flex-direction: column;
    transition: transform 0.15s, box-shadow 0.15s;
}
.tt-lecture:hover { transform: translateY(-1px); box-shadow: 0 6px 20px rgba(0,0,0,0.5); }
.tt-lecture-stripe { height: 2px; width: 100%; flex-shrink: 0; }
.tt-lecture-body { padding: 3px 4px; flex: 1; display: flex; flex-direction: column; min-height: 0; }
.tt-lec-code { font-size: 0.58rem; font-weight: 800; letter-spacing: 0.3px; opacity: 0.9; }
.tt-lec-name { font-size: 0.54rem; font-weight: 500; line-height: 1.1; margin-top: 1px; opacity: 0.85; display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden; }
.tt-lec-hall { display: flex; align-items: center; gap: 3px; font-size: 0.55rem; color: var(--secondary); margin-top: auto; }
.tt-lec-time { font-size: 0.52rem; opacity: 0.55; margin-top: 1px; }
.tt-lec-pill {
    display: inline-block;
    margin-top: 3px;
    padding: 1px 5px;
    border-radius: 4px;
    font-size: 0.55rem; font-weight: 800; letter-spacing: 0.5px;
    align-self: flex-start;
}

/* ── Legend ── */
.tt-legend {
    margin: 14px;
    padding: 14px;
    background: var(--surface);
    border: 1px solid var(--border);
    border-radius: 14px;
}
.tt-legend-header { display: flex; justify-content: space-between; align-items: center; margin-bottom: 12px; }
.tt-legend-title { font-size: 0.9rem; font-weight: 700; color: var(--secondary); }
.tt-legend-hint { font-size: 0.7rem; color: var(--text-muted); font-style: italic; }
.tt-legend-item {
    display: flex; align-items: center; gap: 10px;
    padding: 9px 0;
    border-bottom: 1px solid rgba(255,255,255,0.04);
    cursor: pointer;
    transition: background 0.15s;
    border-radius: 6px;
}
.tt-legend-item:last-child { border-bottom: none; }
.tt-legend-item:hover { background: rgba(255,255,255,0.03); padding-left: 6px; }
.tt-legend-dot { width: 7px; height: 7px; border-radius: 50%; background: var(--secondary); flex-shrink: 0; }
.tt-legend-code { font-weight: 700; font-size: 0.85rem; color: var(--secondary); }
.tt-legend-name { font-size: 0.75rem; color: var(--text-muted); margin-top: 1px; }
.tt-legend-arrow { color: var(--text-muted); margin-left: auto; flex-shrink: 0; }

/* ── Empty state ── */
.tt-empty {
    flex: 1;
    display: flex; flex-direction: column; align-items: center; justify-content: center;
    gap: 14px; color: var(--text-muted);
    padding: 48px 24px;
    text-align: center;
}
.tt-empty-icon { color: rgba(212,175,55,0.2); }
.tt-empty-text { font-size: 0.95rem; max-width: 280px; line-height: 1.6; }

/* ── Modal overlay ── */
.tt-modal-overlay {
    position: fixed; inset: 0;
    background: rgba(0,0,0,0.78);
    backdrop-filter: blur(6px);
    display: flex; align-items: flex-end; justify-content: center;
    z-index: 2000;
    padding: 0;
}
@media (min-width: 600px) {
    .tt-modal-overlay { align-items: center; padding: 20px; }
}

.tt-sheet {
    background: #1e1e1e;
    border-top-left-radius: 22px;
    border-top-right-radius: 22px;
    width: 100%; max-width: 500px;
    padding: 10px 18px 32px;
    border-top: 1px solid var(--border);
    max-height: 90vh;
    display: flex; flex-direction: column;
}
@media (min-width: 600px) {
    .tt-sheet { border-radius: 20px; }
}

.tt-sheet-handle {
    width: 36px; height: 4px; border-radius: 2px;
    background: rgba(255,255,255,0.14);
    margin: 6px auto 16px;
}
.tt-sheet-top { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.tt-sheet-icon {
    width: 40px; height: 40px; border-radius: 12px;
    background: rgba(212,175,55,0.1);
    border: 1px solid var(--border);
    display: flex; align-items: center; justify-content: center;
    color: var(--secondary); flex-shrink: 0;
}
.tt-sheet-title { font-size: 1rem; font-weight: 700; color: var(--text); }
.tt-sheet-sub { font-size: 0.78rem; color: var(--text-muted); margin-top: 2px; }
.tt-sheet-close {
    width: 30px; height: 30px; border-radius: 50%;
    background: rgba(255,255,255,0.07);
    border: none; color: var(--text-muted);
    display: flex; align-items: center; justify-content: center;
    cursor: pointer; margin-left: auto;
}
.tt-sheet-divider { height: 1px; background: rgba(255,255,255,0.06); margin-bottom: 14px; }
.tt-sheet-body { flex: 1; overflow-y: auto; }

/* Lecturer card */
.tt-lec-card {
    background: rgba(255,255,255,0.04);
    border: 1px solid var(--border);
    border-radius: 14px;
    padding: 14px;
    margin-bottom: 10px;
}
.tt-lec-top { display: flex; align-items: center; gap: 12px; margin-bottom: 12px; }
.tt-lec-avatar {
    width: 50px; height: 50px; border-radius: 50%;
    background: var(--primary);
    border: 2px solid var(--secondary);
    display: flex; align-items: center; justify-content: center;
    font-size: 1.2rem; font-weight: 800; color: #fff;
    flex-shrink: 0;
}
.tt-lec-name { font-weight: 700; font-size: 1rem; }
.tt-lec-type { font-size: 0.75rem; color: var(--text-muted); margin-top: 2px; }
.tt-lec-badges { display: flex; gap: 6px; margin-top: 5px; }
.tt-lec-badge {
    padding: 2px 8px; border-radius: 20px;
    background: rgba(212,175,55,0.1);
    border: 1px solid var(--border);
    font-size: 0.68rem; font-weight: 600; color: var(--secondary);
}
.tt-lec-rows { background: rgba(0,0,0,0.2); border-radius: 8px; padding: 0 10px; }
.tt-lec-row {
    display: flex; align-items: center; gap: 10px;
    padding: 8px 0;
    border-bottom: 1px solid rgba(255,255,255,0.05);
    font-size: 0.82rem; color: #ccc;
}
.tt-lec-row:last-child { border-bottom: none; }
.tt-lec-row svg { color: var(--secondary); flex-shrink: 0; width: 14px; }

/* Action modal */
.tt-action-modal {
    background: #1c1c1c;
    border: 1px solid var(--border);
    border-radius: 20px;
    padding: 22px;
    width: 100%; max-width: 440px;
}
.tt-modal-title { font-size: 1.1rem; font-weight: 700; color: var(--secondary); text-align: center; margin-bottom: 6px; }
.tt-modal-sub { font-size: 0.8rem; color: var(--text-muted); text-align: center; margin-bottom: 18px; }
.tt-join-zoom {
    display: flex; align-items: center; gap: 10px;
    background: rgba(155,89,182,0.12);
    border: 1px solid #9b59b6;
    border-radius: 10px;
    padding: 12px;
    margin-bottom: 14px;
    cursor: pointer; width: 100%;
    color: #e0c3fc; font-weight: 700; font-size: 0.9rem;
}
.tt-action-btn {
    display: flex; align-items: center; gap: 10px;
    padding: 13px;
    border-radius: 12px;
    border-width: 1.5px; border-style: solid;
    background: transparent;
    color: inherit; font-family: inherit; font-size: 0.9rem; font-weight: 600;
    cursor: pointer; width: 100%; margin-bottom: 8px;
    transition: background 0.15s;
}
.tt-action-btn:hover { background: rgba(255,255,255,0.04); }

/* Cancel form */
.tt-textarea {
    width: 100%; height: 90px;
    background: rgba(255,255,255,0.05);
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 10px;
    padding: 12px; color: #ddd;
    font-family: inherit; font-size: 0.88rem;
    resize: vertical; outline: none;
    margin-bottom: 14px;
}
.tt-input {
    width: 100%;
    background: rgba(255,255,255,0.05);
    border: 1px solid rgba(255,255,255,0.12);
    border-radius: 10px;
    padding: 11px 12px; color: #ddd;
    font-family: inherit; font-size: 0.88rem;
    outline: none;
    margin-bottom: 14px;
}
.tt-check-row { display: flex; align-items: center; gap: 10px; margin-bottom: 14px; font-size: 0.85rem; color: #ccc; cursor: pointer; }
.tt-modal-btns { display: flex; gap: 10px; margin-top: 4px; }
.tt-btn-cancel-form {
    flex: 1; padding: 12px;
    border-radius: 10px;
    background: rgba(255,255,255,0.06);
    border: 1px solid rgba(255,255,255,0.1);
    color: var(--text-muted); font-family: inherit; font-size: 0.88rem; font-weight: 600;
    cursor: pointer;
}
.tt-btn-confirm {
    flex: 1; padding: 12px;
    border-radius: 10px;
    background: var(--primary);
    border: none; color: #fff;
    font-family: inherit; font-size: 0.88rem; font-weight: 700;
    cursor: pointer;
}
.tt-tabs { display: flex; gap: 8px; margin-bottom: 16px; }
.tt-tab {
    flex: 1; padding: 9px 8px; border-radius: 10px;
    border: 2px solid transparent;
    font-family: inherit; font-size: 0.82rem; font-weight: 700;
    cursor: pointer; background: transparent;
    transition: all 0.2s;
}

/* Loading */
.tt-loading {
    flex: 1; display: flex; flex-direction: column;
    align-items: center; justify-content: center;
    gap: 12px; color: var(--text-muted);
}
.spin { animation: spin 0.9s linear infinite; }
@keyframes spin { to { transform: rotate(360deg); } }

/* ── Responsive ── */
@media (max-width: 768px) {
    .tt-left { display: none; }
    .tt-left.mobile-open {
        display: flex;
        position: fixed; inset: 0; z-index: 500;
        width: 300px;
        box-shadow: 4px 0 30px rgba(0,0,0,0.6);
    }
    .tt-mobile-filter-btn { display: flex !important; }
}
.tt-mobile-filter-btn { display: none; }
.tt-mobile-overlay {
    display: none;
    position: fixed; inset: 0;
    background: rgba(0,0,0,0.6);
    z-index: 499;
}
.tt-mobile-overlay.open { display: block; }

/* zoom hint */
.tt-zoom-hint {
    display: flex; align-items: center; justify-content: center; gap: 5px;
    padding: 6px 0; font-size: 0.72rem; color: var(--text-muted);
}

/* ── Layout constraints for separate scrolling on desktop ── */
@media (min-width: 769px) {
    body:has(.tt-root) {
        overflow: hidden !important;
        height: 100vh !important;
    }
    body:has(.tt-root) div:has(> .main-content) {
        height: 100vh !important;
        overflow: hidden !important;
        display: flex !important;
        flex-direction: column !important;
    }
    body:has(.tt-root) footer.hide-mobile {
        display: none !important;
    }
    body:has(.tt-root) .main-content {
        flex: 1 !important;
        display: flex !important;
        flex-direction: column !important;
        overflow: hidden !important;
        min-height: 0 !important;
        padding: 10px 20px !important;
        max-width: 1400px !important;
        width: 100% !important;
        margin: 0 auto !important;
    }
    body:has(.tt-root) .tt-root {
        flex: 1 !important;
        display: flex !important;
        flex-direction: column !important;
        overflow: hidden !important;
        min-height: 0 !important;
    }
}
`;

/* ─── Main Component ────────────────────────────────────────────── */
const UserTimetable = () => {
    const [allCourses, setAllCourses] = useState([]);
    const [coursesCatalog, setCoursesCatalog] = useState([]);
    const [selectedMediums, setSelectedMediums] = useState({});
    const [departments, setDepartments] = useState([]);
    const [selectedDepartment, setSelectedDepartment] = useState('');
    const [filteredCourses, setFilteredCourses] = useState([]);
    const [selectedCourses, setSelectedCourses] = useState([]);
    const [conflicts, setConflicts] = useState([]);
    const [loading, setLoading] = useState(true);
    const [isGeneratingPDF, setIsGeneratingPDF] = useState(false);
    const [isSaving, setIsSaving] = useState(false);
    const [userRole, setUserRole] = useState('student');
    const [user, setUser] = useState(null);
    const [searchQuery, setSearchQuery] = useState('');
    const [isSearchFocused, setIsSearchFocused] = useState(false);
    const [showDownloadOptions, setShowDownloadOptions] = useState(false);
    const [pdfMode, setPdfMode] = useState(null); // 'semester', 'nextWeek', or null
    const [weekOffset, setWeekOffset] = useState(0);
    const [allLecturers, setAllLecturers] = useState([]);
    const [showLecturerModal, setShowLecturerModal] = useState(false);
    const [selectedCourseLecturers, setSelectedCourseLecturers] = useState([]);
    const [selectedLegendCourse, setSelectedLegendCourse] = useState(null);
    const [lecturerLoading, setLecturerLoading] = useState(false);
    const [showActionModal, setShowActionModal] = useState(false);
    const [selectedEntry, setSelectedEntry] = useState(null);
    const [isOnlineMode, setIsOnlineMode] = useState(false);
    const [isOnlineEntry, setIsOnlineEntry] = useState(false);
    const [zoomLink, setZoomLink] = useState('');
    const [cancelReason, setCancelReason] = useState('');
    const [keepHallReserved, setKeepHallReserved] = useState(false);
    const [isSubmitting, setIsSubmitting] = useState(false);
    const [mobileSidebarOpen, setMobileSidebarOpen] = useState(false);
    const [selectedDate, setSelectedDate] = useState('');

    const navigate = useNavigate();

    /* ─ Data loading ─ */
    useEffect(() => {
        const unsub = authService.onAuthStateChanged(async (u) => {
            if (u) {
                setUser(u);
                loadAllCourses(u);
                try {
                    const profile = await userService.getUserProfile(u.uid);
                    if (profile) setUserRole((profile.role || 'student').toLowerCase());
                } catch {}
            } else navigate('/login');
        });
        return () => unsub();
    }, []);

    useEffect(() => {
        let filtered = coursesCatalog;
        if (selectedDepartment) filtered = filtered.filter(c => c.departmentName === selectedDepartment || c.faculty === selectedDepartment);
        if (searchQuery) {
            const q = searchQuery.toLowerCase();
            filtered = filtered.filter(c =>
                (c.name || '').toLowerCase().includes(q) ||
                (c.code || '').toLowerCase().includes(q)
            );
        }
        setFilteredCourses(filtered);
    }, [selectedDepartment, searchQuery, coursesCatalog]);

    useEffect(() => { detectConflicts(); }, [selectedCourses, allCourses]);

    const loadAllCourses = async (currentUser) => {
        setLoading(true);
        try {
            const [hallsData, coursesData, deptsData, bookingsData] = await Promise.all([
                hallService.getAllHalls() || [],
                courseService.getAllCourses() || [],
                miscService.getDepartments() || [],
                bookingService.getAllBookings() || []
            ]);
            setCoursesCatalog(coursesData);
            try {
                const allUsersData = await userService.getAllUsers();
                if (Array.isArray(allUsersData)) {
                    setAllLecturers(allUsersData.filter(u => ['lecturer','lecture','staff'].includes(String(u.role||'').toLowerCase())));
                }
            } catch { setAllLecturers([]); }

            const allRawEntries = await timetableService.getAllTimetableEntries();
            const allEntries = allRawEntries.map(e => {
                const hall = (hallsData||[]).find(h => h.id === e.hallId);
                return { ...e, hallName: hall ? hall.name : 'Unknown Hall', hallLat: hall?.latitude, hallLng: hall?.longitude };
            });

            const reschedules = (bookingsData||[]).filter(b => b && (b.type === 'reschedule' || b.type === 'extra') && (b.status==='approved'||b.status==='completed'||b.status==='cancelled'));
            const mappedReschedules = reschedules.map(b => {
                const hall = (hallsData||[]).find(h => h.id === b.hallId);
                const ts = b.timeSlot || '00:00-00:00';
                const [start,end] = ts.includes(' - ') ? ts.split(' - ') : ts.split('-');
                const daysArr = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'];
                let dayName = 'Monday';
                let dateStr = '';
                if (b.date && typeof b.date.toDate === 'function') dateStr = b.date.toDate().toISOString().split('T')[0];
                else if (b.date instanceof Date) dateStr = b.date.toISOString().split('T')[0];
                else if (typeof b.date === 'string') dateStr = b.date;
                try { if (dateStr) dayName = daysArr[new Date(dateStr).getDay()]; } catch {}
                return { id:b.id, courseId:b.courseId, courseName:b.courseName, startTime:start?.trim()||'00:00', endTime:end?.trim()||'00:00', dayOfWeek:dayName, hallId:b.hallId, hallName:hall?hall.name:'Unknown', isReschedule:true, date:dateStr, status:b.status, isOnline:b.isOnline, zoomLink:b.zoomLink, keepHall:b.keepHall };
            });

            setAllCourses([...allEntries, ...mappedReschedules]);
            setDepartments(deptsData.map(d => d.name).sort());

            if (currentUser) {
                const [savedIds, profile] = await Promise.all([
                    timetableService.getUserTimetable(currentUser.uid),
                    userService.getUserProfile(currentUser.uid)
                ]);
                const role = profile ? (profile.role || 'student').toLowerCase() : 'student';
                const isLec = role === 'lecturer' || role === 'lecture';
                const effectiveIds = isLec ? (profile?.savedCourses || []) : (savedIds || []);
                const effectiveMediums = profile?.savedCoursesMediums || {};
                setSelectedMediums(effectiveMediums);
                if (effectiveIds.length > 0) setSelectedCourses(coursesData.filter(c => effectiveIds.includes(c.id)));
            }
        } catch (err) { console.error(err); }
        finally { setLoading(false); }
    };

    const getDisplayedEntries = () => {
        if (!allCourses || !selectedCourses) return [];
        return allCourses.filter(entry => {
            if (!entry) return false;
            return selectedCourses.some(course => {
                if (!course) return false;
                const courseId = course.id;
                const courseCode = (course.code||'').toLowerCase().replace(/\s+/g,'');
                const courseName = (course.name||'').toLowerCase().replace(/\s+/g,'');
                const entryCourseName = (entry.courseName||'').toLowerCase().replace(/\s+/g,'');
                const entryCourseCode = (entry.courseCode||'').toLowerCase().replace(/\s+/g,'');
                const matchesCourse = (entry.courseIds && Array.isArray(entry.courseIds) && entry.courseIds.includes(courseId)) ||
                    entry.courseName === course.name || entryCourseName === courseName ||
                    (courseCode && entryCourseName.includes(courseCode)) ||
                    (courseCode && entryCourseCode.includes(courseCode)) ||
                    (entry.courseId && entry.courseId === courseId);

                if (!matchesCourse) return false;

                if (entry.isReschedule) return true;

                const userSelectedMedium = selectedMediums[course.id];
                const entryMedium = entry.medium || 'EML';
                if (userSelectedMedium) {
                    const mediums = Array.isArray(userSelectedMedium)
                        ? userSelectedMedium
                        : (typeof userSelectedMedium === 'string' ? userSelectedMedium.split(',').map(m => m.trim()) : [userSelectedMedium]);
                    return mediums.some(m => m.toUpperCase() === entryMedium.toUpperCase());
                }
                return true;
            });
        });
    };

    const detectConflicts = () => {
        const displayed = getDisplayedEntries();
        const list = [];
        for (let i = 0; i < displayed.length; i++) {
            for (let j = i+1; j < displayed.length; j++) {
                const a = displayed[i], b = displayed[j];
                if (a.dayOfWeek === b.dayOfWeek && a.startTime < b.endTime && a.endTime > b.startTime) {
                    list.push({ course1: a.courseName, course2: b.courseName, day: a.dayOfWeek });
                }
            }
        }
        setConflicts(list);
    };

    const toggleCourseSelection = (course) => {
        const isSelected = selectedCourses.some(c => c.id === course.id);
        if (isSelected) {
            setSelectedCourses(selectedCourses.filter(c => c.id !== course.id));
            const newMediums = { ...selectedMediums };
            delete newMediums[course.id];
            setSelectedMediums(newMediums);
        } else {
            setSelectedCourses([...selectedCourses, course]);
            setSelectedMediums({ ...selectedMediums, [course.id]: 'EML' });
        }
    };

    const handleUpdateCourseMedium = (courseId, medium) => {
        setSelectedMediums(prev => ({
            ...prev,
            [courseId]: medium
        }));
    };

    const getCourseDetails = (course) => {
        if (!course) return { id:'', code:'', name:'Unknown' };
        let d = { id: course.id||'', code: course.code||course.courseCode||'', name: course.name||course.courseName||'Unknown Course' };
        if (!d.code) {
            const cName = d.name;
            if (cName.includes(' - ')) { const p = cName.split(' - '); d.code = p[0].trim(); d.name = p.slice(1).join(' - ').trim(); }
        }
        return d;
    };

    const handleSaveTimetable = async () => {
        if (!user) return;
        setIsSaving(true);
        try {
            await timetableService.saveUserTimetable(user.uid, selectedCourses.map(c => c.id), selectedMediums);
            alert('Timetable saved!');
        } catch { alert('Failed to save.'); }
        finally { setIsSaving(false); }
    };

    const handleShowLecturerInfo = async (course) => {
        setSelectedLegendCourse(course);
        setShowLecturerModal(true);
        setLecturerLoading(true);
        try {
            let found = allLecturers.filter(l => l.savedCourses?.includes(course.id) || l.savedCourses?.includes(course.code));
            if (found.length === 0) found = await userService.getLecturersByCourse(course.id || course.code);
            setSelectedCourseLecturers(found);
        } catch { setSelectedCourseLecturers([]); }
        finally { setLecturerLoading(false); }
    };

    const openGoogleMaps = (hallName, lat, lng) => {
        const url = (lat && lng)
            ? `https://www.google.com/maps/search/?api=1&query=${lat},${lng}`
            : `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(hallName + ' University of Sri Jayewardenepura')}`;
        window.open(url, '_blank');
    };

    const downloadTimetableAsPDF = async (mode) => {
        if (selectedCourses.length === 0) { alert('Please select courses first.'); return; }
        setIsGeneratingPDF(true);
        setPdfMode(mode);
        try {
            const gridEl = document.querySelector('.tt-pdf-capture');
            if (!gridEl) throw new Error("Capture element not found");

            // Apply specific PDF styles depending on mode
            const style = document.createElement('style');
            style.id = 'pdf-export-styles';
            style.innerHTML = `
                .tt-now-line { display: none !important; }
                .tt-zoom-hint { display: none !important; }
                .tt-pdf-capture {
                    background: #0f0f0f !important;
                    padding: 20px !important;
                    display: flex !important;
                    flex-direction: column !important;
                    gap: 30px !important;
                    width: max-content !important;
                    min-width: 100% !important;
                }
                .tt-day-col {
                    width: 130px !important;
                }
                .tt-legend {
                    margin-top: 0 !important;
                    width: 100% !important;
                    max-width: 960px !important;
                }
            `;
            document.head.appendChild(style);

            // Give React a moment to re-render the grid in pdfMode
            await new Promise(r => setTimeout(r, 300));

            const canvas = await html2canvas(gridEl, {
                scale: 2,
                useCORS: true,
                backgroundColor: '#0f0f0f',
                windowWidth: gridEl.scrollWidth,
                windowHeight: gridEl.scrollHeight
            });

            document.head.removeChild(style);

            const imgData = canvas.toDataURL('image/png');
            const pdf = new jsPDF('landscape', 'pt', 'a4');
            
            const pdfWidth = pdf.internal.pageSize.getWidth();
            const pdfHeight = pdf.internal.pageSize.getHeight();
            
            // Margins and title area
            const marginX = 40;
            const startY = 100;
            
            let title = mode === 'semester' ? 'Official Semester Timetable' : "Next Week's Timetable";
            if (mode === 'nextWeek') {
                const daysToNextMonday = today.getDay() === 0 ? 1 : (8 - today.getDay());
                const nextWeekStart = new Date(today);
                nextWeekStart.setDate(today.getDate() + daysToNextMonday);
                const nextWeekEnd = new Date(nextWeekStart);
                nextWeekEnd.setDate(nextWeekStart.getDate() + 6);
                const startStr = nextWeekStart.toISOString().split('T')[0];
                const endStr = nextWeekEnd.toISOString().split('T')[0];
                title = `Timetable: ${startStr} to ${endStr}`;
            }

            // Draw Logo Centered at the top
            try {
                pdf.addImage(logo, 'PNG', (pdfWidth / 2) - 17.5, 12, 35, 35);
            } catch (logoErr) {
                console.warn('Failed to add logo to PDF:', logoErr);
            }

            pdf.setFontSize(22);
            pdf.setTextColor(212, 175, 55); // secondary
            pdf.text(title, pdfWidth / 2, 64, { align: 'center' });
            
            pdf.setFontSize(10);
            pdf.setTextColor(150, 150, 150);
            pdf.text('FHSS Connect · University of Sri Jayewardenepura', pdfWidth / 2, 79, { align: 'center' });

            // Calculate image dimensions to fit within PDF
            const maxImgWidth = pdfWidth - (marginX * 2);
            const maxImgHeight = pdfHeight - startY - 20;
            
            const ratio = Math.min(maxImgWidth / canvas.width, maxImgHeight / canvas.height);
            const finalW = canvas.width * ratio;
            const finalH = canvas.height * ratio;
            
            // Center the image horizontally
            const xPos = marginX + (maxImgWidth - finalW) / 2;

            pdf.addImage(imgData, 'PNG', xPos, startY, finalW, finalH);
            pdf.save(`timetable_${mode}.pdf`);
            
        } catch (err) {
            console.error('PDF generation error:', err);
            alert('Failed to generate PDF.');
            const s = document.getElementById('pdf-export-styles');
            if(s) s.remove();
        } finally {
            setIsGeneratingPDF(false);
            setPdfMode(null);
            setShowDownloadOptions(false);
        }
    };

    /* ─ Render ─ */
    const isLecturer = ['lecturer','lecture','admin'].includes(userRole);
    const isLecturerOnly = ['lecturer','lecture'].includes(userRole);
    const today = new Date();
    const todayName = ['Sunday','Monday','Tuesday','Wednesday','Thursday','Friday','Saturday'][today.getDay()];
    const nowMinutes = today.getHours() * 60 + today.getMinutes();
    const showNowLine = nowMinutes >= DAY_START_MIN && nowMinutes <= END_HOUR * 60;

    // Calculate selected week range string
    const WEEK_DAYS_ORDER = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
    const todayDoW = today.getDay(); // 0=Sun..6=Sat
    const toMonday = todayDoW === 0 ? -6 : 1 - todayDoW;
    const selectedWeekMonday = new Date(today);
    selectedWeekMonday.setDate(today.getDate() + toMonday + (weekOffset * 7));
    const selectedWeekSunday = new Date(selectedWeekMonday);
    selectedWeekSunday.setDate(selectedWeekMonday.getDate() + 6);

    const startStr = selectedWeekMonday.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    let endStr = '';
    if (selectedWeekMonday.getMonth() === selectedWeekSunday.getMonth()) {
        endStr = selectedWeekSunday.getDate().toString();
    } else {
        endStr = selectedWeekSunday.toLocaleDateString('en-US', { month: 'short', day: 'numeric' });
    }
    let weekLabel = '';
    if (weekOffset === 0) weekLabel = 'This Week';
    else if (weekOffset === 1) weekLabel = 'Next Week';
    else weekLabel = `Week +${weekOffset}`;

    const weekRangeStr = `${weekLabel} (${startStr} – ${endStr})`;

    const renderDayColumn = (day) => {
        const WEEK_DAYS_ORDER = ['Monday','Tuesday','Wednesday','Thursday','Friday','Saturday','Sunday'];
        const todayDoW = today.getDay(); // 0=Sun..6=Sat
        const toMonday = todayDoW === 0 ? -6 : 1 - todayDoW;
        
        // Use effectiveWeekOffset from pdfMode or state
        const effectiveWeekOffset = pdfMode === 'nextWeek' ? 1 : weekOffset;
        
        const selectedWeekMonday = new Date(today);
        selectedWeekMonday.setDate(today.getDate() + toMonday + (effectiveWeekOffset * 7));
        
        const colIdx = WEEK_DAYS_ORDER.indexOf(day);
        const colDate = new Date(selectedWeekMonday);
        colDate.setDate(selectedWeekMonday.getDate() + (colIdx >= 0 ? colIdx : 0));
        
        const targetDateStr = `${colDate.getFullYear()}-${String(colDate.getMonth()+1).padStart(2,'0')}-${String(colDate.getDate()).padStart(2,'0')}`;

        const isToday = day.toLowerCase() === todayName.toLowerCase();
        const isActualToday = isToday && (effectiveWeekOffset === 0);

        const dayEntries = getDisplayedEntries().filter(e => (e.dayOfWeek||'').toLowerCase() === day.toLowerCase());

        return (
            <div key={day} className="tt-day-col">
                <div className={`tt-day-header${isActualToday ? ' today' : ''}`} style={{ height: '44px', display: 'flex', flexDirection: 'column', gap: '1px', justifyContent: 'center' }}>
                    <span className="tt-dh-name" style={{ fontSize: '0.68rem' }}>{day.substring(0,3).toUpperCase()}</span>
                    <span className="tt-dh-date" style={{ fontSize: '0.62rem', opacity: 0.6 }}>{colDate.toLocaleDateString('en-US', { month: 'short', day: 'numeric' })}</span>
                    {isActualToday && <div className="tt-today-dot" />}
                </div>
                <div className="tt-day-content">
                    {timeSlots.map((_,i) => <div key={i} className="tt-hour-row" />)}

                    {isActualToday && showNowLine && (
                        <div className="tt-now-line" style={{ top: nowMinutes - DAY_START_MIN }}>
                            <div className="tt-now-dot" />
                        </div>
                    )}

                    {dayEntries.map((entry, idx) => {
                        const startMin = timeToMinutes(entry.startTime);
                        const endMin = timeToMinutes(entry.endTime);
                        const top = startMin - DAY_START_MIN;
                        const height = endMin - startMin;
                        if (height <= 0 || top < 0) return null;

                        // Hide ended lectures for today
                        if (isActualToday && endMin <= nowMinutes) return null;

                        // Hide reschedules that are not for this specific date.
                        if (entry.isReschedule) {
                          let entryDateStr = '';
                          if (typeof entry.date === 'string') {
                            entryDateStr = entry.date.slice(0, 10);
                          } else if (entry.date instanceof Date) {
                            entryDateStr = `${entry.date.getFullYear()}-${String(entry.date.getMonth()+1).padStart(2,'0')}-${String(entry.date.getDate()).padStart(2,'0')}`;
                          } else if (entry.date && typeof entry.date.toDate === 'function') {
                            const d = entry.date.toDate();
                            entryDateStr = `${d.getFullYear()}-${String(d.getMonth()+1).padStart(2,'0')}-${String(d.getDate()).padStart(2,'0')}`;
                          }
                          if (!entryDateStr || entryDateStr !== targetDateStr) return null;
                        }

                        // Hide cancelled reschedules
                        if (entry.isReschedule && entry.status === 'cancelled') return null;

                        // Logic for Semester Timetable vs Weekly Timetable
                        const isReschedule = !!entry.isReschedule;
                        if (pdfMode === 'semester' && isReschedule) return null;

                        const isCancelled = (pdfMode === 'semester') ? false : (!isReschedule && entry.cancelledDates?.some(c => {
                            const cd = String(c.date||'').trim();
                            return cd === targetDateStr || cd.replace(/\//g,'-') === targetDateStr;
                        }));

                        if (pdfMode === 'nextWeek' && isCancelled) return null;

                        const onlineInfo = (pdfMode === 'semester') ? null : ((isReschedule && entry.isOnline && entry.date === targetDateStr)
                            ? { zoomLink: entry.zoomLink }
                            : entry.onlineDates?.find(o => {
                                const od = String(o.date||'').trim();
                                return od === targetDateStr || od.replace(/\//g,'-') === targetDateStr;
                            }));
                        const isOnline = !!onlineInfo;

                        // Color logic matching mobile
                        let gradA, gradB, borderCol, textCol, pillBg, pillText, stripeCol, pill = '';
                        if (isCancelled)      { 
                            gradA='rgba(192, 57, 43, 0.22)'; 
                            gradB='rgba(26, 26, 26, 0.95)'; 
                            borderCol='rgba(231, 76, 60, 0.45)'; 
                            textCol='#eee'; 
                            pillBg='rgba(231, 76, 60, 0.15)';
                            pillText='#e74c3c';
                            stripeCol='#e74c3c';
                            pill='CANCELLED'; 
                        }
                        else if (isOnline)    { 
                            gradA='rgba(227, 131, 5, 0.22)'; 
                            gradB='rgba(26, 26, 26, 0.95)'; 
                            borderCol='rgba(255, 159, 67, 0.45)'; 
                            textCol='#eee'; 
                            pillBg='rgba(255, 159, 67, 0.15)';
                            pillText='#ff9f43';
                            stripeCol='#ff9f43';
                            pill='ONLINE'; 
                        }
                        else if (isReschedule) { 
                            gradA='rgba(46, 204, 113, 0.18)'; 
                            gradB='rgba(30, 132, 73, 0.05)'; 
                            borderCol='rgba(46, 204, 113, 0.4)'; 
                            textCol='#fff'; 
                            pillBg='rgba(46, 204, 113, 0.15)';
                            pillText='#2ecc71';
                            stripeCol='#2ecc71';
                            pill='MAKEUP'; 
                        }
                        else                  { gradA=T.primary; gradB='#1a1a1a'; borderCol=T.secondary; textCol='#fff'; }

                        if (!pillBg) pillBg = borderCol.includes('rgba') ? 'rgba(212, 175, 55, 0.15)' : `${borderCol}25`;
                        if (!pillText) pillText = borderCol;
                        if (!stripeCol) stripeCol = borderCol;

                        const details = getCourseDetails(entry);

                        return (
                            <div
                                key={`${entry.id}-${idx}`}
                                className="tt-lecture"
                                data-is-reschedule={entry.isReschedule ? 'true' : 'false'}
                                style={{
                                    top: `${top}px`,
                                    height: `${height}px`,
                                    background: `linear-gradient(135deg, ${gradA}, ${gradB})`,
                                    borderColor: borderCol,
                                    color: textCol,
                                    opacity: isCancelled ? 0.8 : 1,
                                    cursor: isCancelled ? 'default' : 'pointer'
                                }}
                                onClick={() => {
                                    if (isCancelled) return;
                                    if (isOnline && !isLecturer && onlineInfo?.zoomLink) { window.open(onlineInfo.zoomLink,'_blank'); return; }
                                    if (isLecturer) {
                                        setSelectedEntry(entry);
                                        setSelectedDate(targetDateStr);
                                        setIsOnlineEntry(isOnline);
                                        setIsOnlineMode(false);
                                        setZoomLink(''); setCancelReason('');
                                        setShowActionModal(true);
                                    } else {
                                        handleShowLecturerInfo(details);
                                    }
                                }}
                            >
                                {pill && <div className="tt-lecture-stripe" style={{ backgroundColor: stripeCol }} />}
                                <div className="tt-lecture-body">
                                    {details.code && (
                                        <div 
                                            className="tt-lec-code" 
                                            style={{ 
                                                color: isCancelled ? '#ff8080' : isOnline ? '#ffcc80' : entry.isReschedule ? '#7dffb3' : textCol,
                                                textDecoration: isCancelled ? 'line-through' : 'none'
                                            }}
                                        >
                                            {details.code} ({entry.medium || 'EML'})
                                        </div>
                                    )}
                                    {height >= 40 && (
                                        <div 
                                            className="tt-lec-name" 
                                            style={{ 
                                                textDecoration: isCancelled ? 'line-through' : 'none',
                                                color: isCancelled ? '#ffcccc' : undefined
                                            }}
                                        >
                                            {details.name}
                                        </div>
                                    )}
                                    {height >= 55 && (
                                        <div
                                            className="tt-lec-hall"
                                            style={{ 
                                                cursor: (isOnline||isCancelled) ? 'default' : 'pointer',
                                                color: isCancelled ? '#ff8080' : entry.isReschedule ? '#7dffb3' : undefined
                                            }}
                                            onClick={e => { if (isOnline||isCancelled) return; e.stopPropagation(); openGoogleMaps(entry.hallName, entry.hallLat, entry.hallLng); }}
                                        >
                                            {isOnline ? '💻' : isCancelled ? <FaExclamationTriangle style={{ fontSize: 7, color: '#ff8080' }} /> : <FaMapMarkerAlt style={{ fontSize: 7, color: entry.isReschedule ? '#7dffb3' : undefined }} />}
                                            <span style={{ 
                                                textDecoration: (!isOnline&&!isCancelled) ? 'underline' : 'none', 
                                                color: isOnline ? '#ffcc80' : isCancelled ? '#ffcccc' : entry.isReschedule ? '#a3ffd0' : T.secondary 
                                            }}>
                                                {isOnline ? 'Online' : isCancelled ? 'Cancelled' : entry.hallName}
                                            </span>
                                        </div>
                                    )}
                                    {height >= 68 && (
                                        <div 
                                            className="tt-lec-time"
                                            style={{
                                                color: isCancelled ? '#ffcccc' : undefined,
                                                textDecoration: isCancelled ? 'line-through' : 'none',
                                                opacity: isCancelled ? 0.65 : 0.55
                                            }}
                                        >
                                            {entry.startTime}–{entry.endTime}
                                        </div>
                                    )}
                                    {pill && height >= 32 && (
                                        <div className="tt-lec-pill" style={{ background: pillBg, color: pillText, border: `1px solid ${borderCol}` }}>{pill}</div>
                                    )}
                                </div>
                            </div>
                        );
                    })}
                </div>
            </div>
        );
    };

    const handleActionSubmit = async () => {
        if (!selectedEntry) return;
        const todayStr = new Date().toISOString().split('T')[0];
        const actionDate = selectedDate || todayStr;
        const courseId = selectedEntry.courseId || (selectedEntry.courseIds && selectedEntry.courseIds[0]);
        // Validate before submit
        if (isOnlineMode && !zoomLink) { alert('Please enter a Zoom link'); return; }
        if (!isOnlineMode && !cancelReason) { alert('Please enter a reason'); return; }
        // Close modal and reset state immediately so timetable is inaccessible during reload
        const snapEntry = selectedEntry;
        const snapDate  = actionDate;
        const snapZoom  = zoomLink;
        const snapReason = cancelReason;
        const snapIsOnline = isOnlineEntry;
        const snapIsReschedule = !!selectedEntry.isReschedule;
        const snapKeepHall = keepHallReserved;
        const snapMode  = isOnlineMode;
        setShowActionModal(false);
        setZoomLink(''); setCancelReason('');
        setIsOnlineEntry(false); setIsOnlineMode(false);
        setKeepHallReserved(false); setSelectedDate('');
        setIsSubmitting(true);
        try {
            if (snapMode) {
                await timetableService.setLectureOnline(snapEntry.id, snapDate, snapZoom, courseId, snapIsReschedule, snapKeepHall);
                alert(snapIsOnline ? 'Zoom link updated!' : 'Lecture marked as online!');
            } else {
                if (snapIsOnline) await timetableService.cancelOnlineLecture(snapEntry.id, snapDate, snapReason, courseId, snapIsReschedule);
                else await timetableService.cancelLecture(snapEntry.id, snapDate, snapReason, courseId, snapIsReschedule);
                alert('Done!');
            }
            loadAllCourses(user);
        } catch (err) {
            alert('Error: ' + err.message);
            // Reload anyway so UI reflects actual Firestore state (in case partial write occurred)
            loadAllCourses(user);
        }
        finally { setIsSubmitting(false); }
    };

    const legendCourses = Object.values(
        selectedCourses.reduce((acc, c) => {
            if (!c) return acc;
            const d = getCourseDetails(c);
            const key = d.code || d.name;
            if (!acc[key]) acc[key] = d;
            return acc;
        }, {})
    );

    return (
        <>
            <style>{css}</style>
            <div className="tt-root">

                {/* ── Header ── */}
                <header className="tt-header">
                    <img src={logo} alt="University Logo" className="tt-header-logo" />
                    <div className="tt-header-info">
                        <div style={{ display: 'flex', alignItems: 'center', gap: '15px', flexWrap: 'wrap' }}>
                            <div className="tt-header-title">My Timetable</div>
                            <div className="tt-week-switcher" style={{ 
                                display: 'flex', 
                                alignItems: 'center', 
                                background: 'rgba(255,255,255,0.05)', 
                                borderRadius: '8px', 
                                padding: '3px 8px', 
                                gap: '8px', 
                                border: '1px solid rgba(255,255,255,0.08)' 
                            }}>
                                {weekOffset > 0 && (
                                    <button 
                                        onClick={() => setWeekOffset(prev => prev - 1)} 
                                        style={{ 
                                            background: 'none', 
                                            border: 'none', 
                                            color: '#D4AF37', 
                                            cursor: 'pointer', 
                                            display: 'flex', 
                                            alignItems: 'center', 
                                            padding: '4px',
                                            transition: 'opacity 0.2s'
                                        }}
                                        title="Previous Week"
                                    >
                                        <FaChevronLeft style={{ fontSize: '11px' }} />
                                    </button>
                                )}
                                <span style={{ fontSize: '0.78rem', fontWeight: '700', color: '#fff', letterSpacing: '0.5px' }}>{weekRangeStr}</span>
                                <button 
                                    onClick={() => setWeekOffset(prev => prev + 1)} 
                                    style={{ 
                                        background: 'none', 
                                        border: 'none', 
                                        color: '#D4AF37', 
                                        cursor: 'pointer', 
                                        display: 'flex', 
                                        alignItems: 'center', 
                                        padding: '4px',
                                        transition: 'opacity 0.2s'
                                    }}
                                    title="Next Week"
                                >
                                    <FaChevronRight style={{ fontSize: '11px' }} />
                                </button>
                            </div>
                        </div>
                        <div className="tt-header-sub">FHSS Connect · University of Sri Jayewardenepura</div>
                    </div>
                    <div className="tt-header-actions">
                        <button className="tt-icon-btn tt-mobile-filter-btn" title="Filter courses" onClick={() => setMobileSidebarOpen(true)}>
                            <FaFilter size={14} />
                        </button>
                        <button className="tt-icon-btn" title="Refresh" onClick={() => loadAllCourses(user)}>
                            <FaSync size={13} />
                        </button>
                        {selectedCourses.length > 0 && (
                            <>
                                {!isLecturerOnly && (
                                    <button className="tt-btn tt-btn-save" onClick={handleSaveTimetable} disabled={isSaving}>
                                        {isSaving ? <FaSpinner className="spin" size={13} /> : <FaSave size={13} />}
                                        <span>Save</span>
                                    </button>
                                )}
                                <div style={{ position: 'relative' }}>
                                    <button className="tt-btn tt-btn-download" onClick={() => setShowDownloadOptions(v => !v)} disabled={isGeneratingPDF}>
                                        {isGeneratingPDF ? <FaSpinner className="spin" size={13} /> : <FaDownload size={13} />}
                                        <span>{isGeneratingPDF ? 'Generating…' : 'PDF'}</span>
                                    </button>
                                    {showDownloadOptions && (
                                        <div className="tt-dl-menu">
                                            {[
                                                { mode:'nextWeek', icon:<FaCalendarAlt />, label:"Next Week", sub:'With reschedules & online' },
                                                { mode:'semester', icon:<FaCheckCircle />, label:'Semester', sub:'Official schedule' },
                                            ].map(opt => (
                                                <button key={opt.mode} className="tt-dl-item" onClick={() => { setShowDownloadOptions(false); downloadTimetableAsPDF(opt.mode); }}>
                                                    {opt.icon}
                                                    <div>
                                                        <div>{opt.label}</div>
                                                        <div className="tt-dl-item-sub">{opt.sub}</div>
                                                    </div>
                                                </button>
                                            ))}
                                        </div>
                                    )}
                                </div>
                            </>
                        )}
                    </div>
                </header>

                {/* ── Search (mobile-friendly) ── */}
                {!isLecturerOnly && (
                <div className="tt-search-wrap" style={{ position: 'relative' }}>
                    <div className="tt-search-inner">
                        <FaSearch size={14} color="rgba(212,175,55,0.6)" />
                        <input
                            placeholder="Search courses by name or code..."
                            value={searchQuery}
                            onChange={e => setSearchQuery(e.target.value)}
                            onFocus={() => setIsSearchFocused(true)}
                        />
                        {searchQuery && (
                            <span className="tt-search-clear" onClick={() => { setSearchQuery(''); setIsSearchFocused(false); }}>
                                <FaTimes size={13} />
                            </span>
                        )}
                    </div>
                    {(isSearchFocused || searchQuery) && (
                        <div className="tt-dropdown">
                            <div className="tt-dropdown-header">
                                <span>Available Courses</span>
                                <span className="tt-dropdown-done" onClick={() => { setIsSearchFocused(false); setSearchQuery(''); }}>Done</span>
                            </div>
                            <div className="tt-dropdown-list">
                                {filteredCourses.length === 0
                                    ? <div className="tt-dropdown-empty">No courses found for "{searchQuery}"</div>
                                    : filteredCourses.map(course => (
                                        <div key={course.id} className="tt-dropdown-item" onClick={() => { toggleCourseSelection(course); }}>
                                            <div>
                                                <div className="tt-dropdown-code">
                                                    {course.code}
                                                    {course.faculty && <span className="tt-dept-badge">{course.faculty}</span>}
                                                </div>
                                                <div className="tt-dropdown-name">{course.name}</div>
                                            </div>
                                            <div className="tt-dropdown-check">
                                                {selectedCourses.some(c => c.id === course.id)
                                                    ? <FaCheckCircle size={20} color={T.primary} />
                                                    : <span style={{ fontSize: 20, color: '#ccc' }}>☐</span>
                                                }
                                            </div>
                                        </div>
                                    ))
                                }
                            </div>
                        </div>
                    )}
                </div>
                )}

                {/* ── Selected chips ── */}
                {!isLecturerOnly && (
                <div className="tt-chips-bar">
                    {selectedCourses.length === 0
                        ? <span className="tt-chips-placeholder">Search and add courses above</span>
                        : selectedCourses.map(c => (
                            <div key={c.id} className="tt-chip" onClick={() => toggleCourseSelection(c)}>
                                {c.code}
                                <FaTimes size={9} color="rgba(255,255,255,0.7)" />
                            </div>
                        ))
                    }
                </div>
                )}

                {/* ── Body ── */}
                <div className="tt-body">

                    {/* Mobile overlay */}
                    <div className={`tt-mobile-overlay${mobileSidebarOpen ? ' open' : ''}`} onClick={() => setMobileSidebarOpen(false)} />

                    {/* ── Left sidebar ── */}
                    <aside className={`tt-left${mobileSidebarOpen ? ' mobile-open' : ''}`}>
                        {isLecturerOnly ? (
                            <div className="tt-left-inner" style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '30px 20px', textAlign: 'center', opacity: 0.8 }}>
                                <FaSchool size={48} color="rgba(212,175,55,0.4)" style={{ marginBottom: 20 }} />
                                <div style={{ fontSize: '1.1rem', fontWeight: '700', color: 'var(--text)', marginBottom: 12 }}>Assigned Courses</div>
                                <div style={{ fontSize: '0.85rem', color: 'var(--text-muted)', lineHeight: 1.6 }}>
                                    Your courses are assigned by the administrator.<br/><br/>
                                    If you need to change your assigned courses, please contact your department head.
                                </div>
                            </div>
                        ) : (
                        <div className="tt-left-inner">

                            {/* Dept filter */}
                            <div className="tt-section-label"><FaFilter size={11} /> Filter by Department</div>
                            <select className="tt-select" value={selectedDepartment} onChange={e => setSelectedDepartment(e.target.value)}>
                                <option value="">All Departments</option>
                                {departments.map(d => <option key={d} value={d}>{d}</option>)}
                            </select>

                            {/* Summary */}
                            <div className="tt-summary">
                                <div className="tt-summary-count">{selectedCourses.length}</div>
                                <div className="tt-summary-label">courses selected</div>
                            </div>

                            {/* Conflicts */}
                            {conflicts.length > 0 && (
                                <div className="tt-conflict">
                                    <strong><FaExclamationTriangle style={{ marginRight: 5 }} />Time Conflicts Detected</strong>
                                    {conflicts.map((c,i) => <div key={i}>• {c.course1} & {c.course2} on {c.day}</div>)}
                                </div>
                            )}

                            {/* Course list */}
                            <div className="tt-section-label" style={{ marginTop: 10 }}>Available Courses</div>
                            {loading ? (
                                <div style={{ color: T.textMuted, fontSize: '0.82rem', padding: '16px 0', textAlign: 'center' }}>Loading…</div>
                            ) : filteredCourses.length === 0 ? (
                                <div style={{ color: T.textMuted, fontSize: '0.82rem', padding: '16px 0', textAlign: 'center' }}>No courses found</div>
                            ) : (
                                <div className="tt-course-list">
                                    {filteredCourses.map(course => {
                                        const sel = selectedCourses.some(c => c.id === course.id);
                                        return (
                                            <div
                                                key={course.id}
                                                className={`tt-course-card${sel ? ' selected' : ''}`}
                                                onClick={() => toggleCourseSelection(course)}
                                                style={{ display: 'flex', flexDirection: 'column', alignItems: 'stretch', gap: '6px' }}
                                            >
                                                <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                    {sel && <FaCheckCircle className="tt-check-icon" size={14} />}
                                                    <div>
                                                        <div className="tt-course-code">{course.code}</div>
                                                        <div className="tt-course-name">{course.name}</div>
                                                    </div>
                                                </div>
                                                {sel && (
                                                    <div style={{ display: 'flex', gap: '8px', marginTop: '6px' }} onClick={e => e.stopPropagation()}>
                                                        {['SML', 'EML', 'TML'].map(med => (
                                                            <button
                                                                key={med}
                                                                onClick={() => handleUpdateCourseMedium(course.id, med)}
                                                                style={{
                                                                    flex: 1,
                                                                    padding: '4px 6px',
                                                                    borderRadius: '6px',
                                                                    border: `1px solid ${selectedMediums[course.id] === med ? 'var(--secondary)' : 'rgba(255,255,255,0.15)'}`,
                                                                    background: selectedMediums[course.id] === med ? 'var(--primary)' : 'rgba(255,255,255,0.05)',
                                                                    color: selectedMediums[course.id] === med ? '#ffffff' : '#d0d0d0',
                                                                    fontSize: '0.72rem',
                                                                    fontWeight: 'bold',
                                                                    cursor: 'pointer',
                                                                    transition: 'all 0.2s'
                                                                }}
                                                            >
                                                                {med === 'SML' ? 'Sinhala' : med === 'EML' ? 'English' : 'Tamil'}
                                                            </button>
                                                        ))}
                                                    </div>
                                                )}
                                            </div>
                                        );
                                    })}
                                </div>
                            )}
                        </div>
                        )}
                    </aside>

                    {/* ── Right panel ── */}
                    <main className="tt-right">
                        {loading ? (
                            <div className="tt-loading">
                                <FaSpinner className="spin" size={28} color={T.primary} />
                                <span>Loading timetable…</span>
                            </div>
                        ) : (
                            <>
                                {/* Grid */}
                                <div className="tt-grid-scroll">
                                    <div className="tt-pdf-capture">
                                        <div className="tt-grid">
                                            {/* Time gutter */}
                                            <div className="tt-time-gutter">
                                                {timeSlots.map(t => (
                                                    <div key={t} className="tt-time-cell">{t}</div>
                                                ))}
                                            </div>
                                            {/* Day columns */}
                                            <div className="tt-days">
                                                {DAYS.map(day => renderDayColumn(day))}
                                            </div>
                                        </div>

                                        <div className="tt-zoom-hint">
                                            <FaCalendarAlt size={11} />
                                            <span>Scroll horizontally to see all days</span>
                                        </div>

                                        {/* Legend */}
                                        {selectedCourses.length > 0 && (
                                            <div className="tt-legend">
                                                <div className="tt-legend-header">
                                                    <span className="tt-legend-title">Course Legend</span>
                                                    <span className="tt-legend-hint">Tap to view lecturer info</span>
                                                </div>
                                                {legendCourses.map((d,i) => (
                                                    <div
                                                        key={i}
                                                        className="tt-legend-item"
                                                        onClick={() => handleShowLecturerInfo(d)}
                                                    >
                                                        <div className="tt-legend-dot" />
                                                        <div style={{ flex: 1 }}>
                                                             <div className="tt-legend-code">{d.code || 'No Code'}</div>
                                                             <div className="tt-legend-name">{d.name}</div>
                                                        </div>
                                                        <FaChevronRight size={12} className="tt-legend-arrow" />
                                                    </div>
                                                ))}
                                            </div>
                                        )}
                                    </div>

                                    {/* Empty */}
                                    {selectedCourses.length === 0 && (
                                        <div className="tt-empty">
                                            <FaCalendarAlt size={56} className="tt-empty-icon" />
                                            <div className="tt-empty-text">Search and add courses to build your personalised timetable</div>
                                        </div>
                                    )}
                                </div>
                            </>
                        )}
                    </main>
                </div>

                {/* ── Lecturer Modal (bottom sheet style) ── */}
                {showLecturerModal && (
                    <div className="tt-modal-overlay" onClick={() => setShowLecturerModal(false)}>
                        <div className="tt-sheet" onClick={e => e.stopPropagation()}>
                            <div className="tt-sheet-handle" />
                            <div className="tt-sheet-top">
                                <div className="tt-sheet-icon"><FaSchool size={18} /></div>
                                <div>
                                    <div className="tt-sheet-title">Lecturer Information</div>
                                    {selectedLegendCourse && <div className="tt-sheet-sub">{selectedLegendCourse.code} — {selectedLegendCourse.name}</div>}
                                </div>
                                <button className="tt-sheet-close" onClick={() => setShowLecturerModal(false)}>
                                    <FaTimes size={15} />
                                </button>
                            </div>
                            <div className="tt-sheet-divider" />
                            <div className="tt-sheet-body">
                                {lecturerLoading ? (
                                    <div style={{ padding: '32px', textAlign: 'center', color: T.textMuted }}>
                                        <FaSpinner className="spin" size={22} style={{ marginBottom: 10 }} /><br />Looking up lecturer…
                                    </div>
                                ) : selectedCourseLecturers.length === 0 ? (
                                    <div style={{ padding: '32px', textAlign: 'center', color: T.textMuted }}>
                                        <FaUser size={32} style={{ marginBottom: 12, opacity: 0.4 }} />
                                        <div style={{ fontWeight: 700, color: T.text, marginBottom: 6 }}>No Lecturer Assigned</div>
                                        <div style={{ fontSize: '0.82rem' }}>No lecturer has been assigned to this module yet.</div>
                                    </div>
                                ) : selectedCourseLecturers.map((lec, i) => {
                                    const initials = (lec.name||'L').split(' ').map(w=>w[0]).join('').substring(0,2).toUpperCase();
                                    return (
                                        <div key={lec.id||i} className="tt-lec-card">
                                            <div className="tt-lec-top">
                                                <div className="tt-lec-avatar">{initials}</div>
                                                <div>
                                                    <div className="tt-lec-name">{lec.name}</div>
                                                    <div className="tt-lec-type">{lec.lecturerType || 'Permanent Lecturer'}</div>
                                                    <div className="tt-lec-badges">
                                                        <span className="tt-lec-badge">Assigned</span>
                                                    </div>
                                                </div>
                                            </div>
                                            <div className="tt-lec-rows">
                                                {lec.email && <div className="tt-lec-row"><FaEnvelope /><span>{lec.email}</span></div>}
                                                {lec.phone && <div className="tt-lec-row"><FaUserTag /><span>{lec.phone}</span></div>}
                                                <div className="tt-lec-row"><FaBuilding /><span>{lec.organization || 'University of Sri Jayewardenepura'}</span></div>
                                                {lec.qualifications && <div className="tt-lec-row"><FaUserGraduate /><span>{lec.qualifications}</span></div>}
                                            </div>
                                        </div>
                                    );
                                })}
                            </div>
                            <div style={{ padding: '14px 0 0', textAlign: 'right' }}>
                                <button
                                    style={{ padding: '10px 24px', borderRadius: 10, border: 'none', background: T.secondary, color: T.background, fontWeight: 700, cursor: 'pointer', fontFamily: 'inherit' }}
                                    onClick={() => setShowLecturerModal(false)}
                                >Close</button>
                            </div>
                        </div>
                    </div>
                )}

                {/* ── Action Modal ── */}
                {showActionModal && (
                    <div className="tt-modal-overlay" onClick={() => { setShowActionModal(false); setIsOnlineEntry(false); setIsOnlineMode(false); setKeepHallReserved(false); setZoomLink(''); setCancelReason(''); }}>
                        <div className="tt-action-modal" onClick={e => e.stopPropagation()}>
                            <div className="tt-modal-title">{isOnlineEntry ? '💻 Online Options' : 'Lecture Options'}</div>
                            <div className="tt-modal-sub">{selectedEntry?.courseName}</div>

                            {isOnlineEntry && (() => {
                                const normalize = (d) => {
                                    if (!d) return null;
                                    if (d instanceof Date) return d.toDateString();
                                    if (typeof d.toDate === 'function') return d.toDate().toDateString();
                                    return new Date(d).toDateString();
                                };
                                const zl = selectedEntry?.isReschedule 
                                    ? selectedEntry?.zoomLink 
                                    : selectedEntry?.onlineDates?.find(o => normalize(o.date) === normalize(selectedDate))?.zoomLink;
                                return zl ? (
                                    <button className="tt-join-zoom" onClick={() => window.open(zl,'_blank')}>
                                        <FaVideo /> Join Zoom Session ↗
                                    </button>
                                ) : null;
                            })()}

                            <div className="tt-tabs">
                                <button className="tt-tab" onClick={() => setIsOnlineMode(false)}
                                    style={{ borderColor: !isOnlineMode ? T.danger : 'transparent', background: !isOnlineMode ? 'rgba(231,76,60,0.12)' : 'transparent', color: !isOnlineMode ? T.danger : T.textDim }}>
                                    {isOnlineEntry ? '❌ Cancel' : 'Cancel'}
                                </button>
                                <button className="tt-tab" onClick={() => setIsOnlineMode(true)}
                                    style={{ borderColor: isOnlineMode ? '#e38305' : 'transparent', background: isOnlineMode ? 'rgba(227,131,5,0.15)' : 'transparent', color: isOnlineMode ? '#ffb84d' : T.textDim }}>
                                    {isOnlineEntry ? '🔗 Update Link' : '💻 Go Online'}
                                </button>
                            </div>

                            {isOnlineMode ? (
                                <>
                                    <input className="tt-input" type="url" placeholder="https://zoom.us/j/..." value={zoomLink} onChange={e => setZoomLink(e.target.value)} />
                                    <div className="tt-check-row" onClick={() => setKeepHallReserved(!keepHallReserved)}>
                                        <FaCheckCircle size={18} color={keepHallReserved ? '#e38305' : T.textMuted} />
                                        <span>Keep physical hall reserved</span>
                                    </div>
                                </>
                            ) : (
                                <textarea className="tt-textarea" placeholder="Reason for cancellation…" value={cancelReason} onChange={e => setCancelReason(e.target.value)} />
                            )}

                            <div className="tt-modal-btns">
                                <button className="tt-btn-cancel-form" onClick={() => { setShowActionModal(false); setIsOnlineEntry(false); setIsOnlineMode(false); setKeepHallReserved(false); setZoomLink(''); setCancelReason(''); }}>Close</button>
                                <button
                                    className="tt-btn-confirm"
                                    style={{ background: isOnlineMode ? '#e38305' : T.danger }}
                                    onClick={handleActionSubmit}
                                    disabled={isSubmitting}
                                >
                                    {isSubmitting ? <FaSpinner className="spin" size={13} /> : (
                                        isOnlineMode ? (isOnlineEntry ? 'Update Link' : 'Mark Online') : (isOnlineEntry ? 'Cancel Online' : 'Confirm Cancel')
                                    )}
                                </button>
                            </div>
                        </div>
                    </div>
                )}

            </div>
        </>
    );
};

export default UserTimetable;