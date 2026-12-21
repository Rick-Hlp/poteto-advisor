#!/usr/bin/env node
// Generates plugin.json from single-source metadata and src/prompts.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SESSION_PROMPTS } from '../src/prompts.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const manifest = {
  name: 'poteto-advisor',
  version: '0.7.3',
  description: 'Mira right-rail prompt advisor that fills your composer without auto-sending. How to use: open from Right Rail > Apps > Plugin Pages (pin to rail) and hover "?": (1) diagnose blockers, (2) rewrite drafts with one-click replace & undo, (3) run read-only rule audits. Basic mode works immediately beside Work Sessions (Desktop & Web); optional local helper auto-starts on macOS & Windows for live sync, DMs/groups, .md strategies & models (MIT, pstack).',
  homepage: 'https://github.com/Rick-Hlp/poteto-advisor',
  repository: 'https://github.com/Rick-Hlp/poteto-advisor',
  author: { name: 'Rick' },
  license: 'MIT',
  keywords: ['poteto', 'pstack', 'advisor', 'prompt', 'draft', 'rewrite', 'reframe', 'sharpen', 'audit'],
  extensions: {
    'pro.mira': {
      apiVersion: 1,
      displayName: 'Poteto Advisor',
      displayNameZh: '土豆参谋',
      descriptionZh: 'Mira 右侧栏提问参谋与草稿编辑器，全程只回填不自动发送。怎么用：装完在右栏「应用›插件页面」打开（可固定右栏），滑入顶栏「?」看说明：①卡壳点「我现在该问什么」诊断卡点；②有草稿点「帮我改这句话」对比回填并可撤销；③点「体检规则」只读瘦身。工作会话旁零配置即用（含 Web）；装可选本机助手（支持 macOS/Windows 自启，或对智能体说「帮我装土豆参谋本机助手」）解锁实时抓框、私聊群聊、策略与模型切换。MIT。',
      icon: 'pro.mira/assets/icon.png',
      cover: 'pro.mira/assets/cover.png',
      screenshots: [
        {
          src: 'pro.mira/assets/shot-1-guide.png',
          caption: 'Step 1 · Open & Setup: open in Right Rail > Apps > Plugin Pages (pin); hover "?" for EN/ZH guide; macOS & Windows helper auto-start.',
          captionZh: '第 1 步 · 打开与上手：右栏「应用›插件页面」打开土豆参谋（可固定右栏），滑入顶栏「?」看中英文三步说明；支持 macOS / Windows 一键装本机助手自启。',
        },
        {
          src: 'pro.mira/assets/shot-2-polish.png',
          caption: 'Step 2 · Diagnose & Rewrite: pick one Option A/B follow-up or rewrite drafts side by side, then replace without sending (with undo).',
          captionZh: '第 2 步 · 诊断与改写：卡壳点「我现在该问什么」按方案 A/B 任选一条；有草稿点「帮我改这句话」对比回填（不发送，随时可撤销）。',
        },
        {
          src: 'pro.mira/assets/shot-3-audit-helper.png',
          caption: 'Step 3 · Read-Only Audit & Models: audit workspace/Bot/global rules with zero edits; hot-reload .md strategies & switch models.',
          captionZh: '第 3 步 · 规则体检与策略模型：随当前会话/Bot/公共范围动态只读体检活规则（零改动）；支持外置 .md 策略热切换与全局模型/额度选择。',
        },
      ],
      permissions: ['session:read', 'session:prompt'],
      functions: {
        entry: 'pro.mira/functions.js',
        timeoutSec: 30,
      },
      contributes: {
        apps: [
          {
            id: 'advisor',
            title: 'Poteto Advisor',
            titleZh: '土豆参谋',
            ui: 'pro.mira/ui/panel.html',
            scope: 'session',
            surfaces: ['desktop', 'web'],
            status: true,
            prompts: [
              {
                id: 'stuck',
                title: 'What should I ask next',
                titleZh: '我现在该问什么',
                prompt: SESSION_PROMPTS.stuck,
              },
              {
                id: 'polish',
                title: 'Rewrite this draft',
                titleZh: '帮我改这句话',
                prompt: SESSION_PROMPTS.polish,
              },
              {
                id: 'audit',
                title: 'Read-only rule audit',
                titleZh: '只读规则体检',
                prompt: SESSION_PROMPTS.audit,
              },
            ],
          },
        ],
        tools: [
          {
            name: 'report_result',
            fn: 'reportResult',
            description: 'Deliver structured Poteto Advisor output (stuck diagnosis, draft rewrite diff, or read-only rule audit table) back to the right-rail Poteto Advisor panel.',
            input: {
              type: 'object',
              properties: {
                action: { type: 'string', enum: ['stuck', 'polish', 'audit'] },
                diagnosis: { type: 'string' },
                missing: { type: 'string' },
                terms: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: { term: { type: 'string' }, plain: { type: 'string' } },
                    required: ['term', 'plain'],
                  },
                },
                suggestions: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: { label: { type: 'string' }, text: { type: 'string' }, why: { type: 'string' } },
                    required: ['text'],
                  },
                },
                original: { type: 'string' },
                rewritten: { type: 'string' },
                changes: { type: 'array', items: { type: 'string' } },
                note: { type: 'string' },
                summary: { type: 'string' },
                filesChecked: { type: 'array', items: { type: 'string' } },
                protectedFiles: { type: 'array', items: { type: 'string' } },
                rows: {
                  type: 'array',
                  items: {
                    type: 'object',
                    properties: {
                      file: { type: 'string' },
                      original: { type: 'string' },
                      category: { type: 'string' },
                      suggestion: { type: 'string' },
                      reason: { type: 'string' },
                    },
                  },
                },
                markdownTable: { type: 'string' },
                auditScopeLabel: { type: 'string' },
              },
              required: ['action'],
            },
          },
        ],
      },
    },
  },
};

fs.writeFileSync(path.join(ROOT, 'plugin.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`Generated plugin.json v${manifest.version} (session-scoped basic mode + local helper support)`);
