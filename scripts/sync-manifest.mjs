#!/usr/bin/env node
// Generates plugin.json from single-source metadata.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const manifest = {
  name: 'poteto-advisor',
  version: '0.5.0',
  description: 'Poteto Advisor right-rail panel: live composer sync, auto-inherited model (session / Bot / Mira Bot for channels) with drawer override, stuck diagnosis, draft polishing with diff/replace/undo, and read-only rule audit. Derived from pstack (MIT, Lauren Tan 2026).',
  author: { name: 'Rick' },
  license: 'MIT',
  keywords: ['poteto', 'pstack', 'advisor', 'prompt', 'reframe', 'sharpen', 'audit'],
  extensions: {
    'pro.mira': {
      apiVersion: 1,
      displayName: 'Poteto Advisor',
      displayNameZh: '土豆参谋',
      descriptionZh: 'Mira 右栏「土豆参谋 🥔」：实时抓取当前会话/Bot私聊/群聊输入框草稿并随切换自动同步；自动继承当前工作会话或当前 Bot 模型（频道默认 Mira Bot 模型，支持抽屉随时手动切换）。支持卡壳诊断、改前改后对比回填与一键撤销、只读规则体检。含 pstack MIT 许可（Lauren Tan 2026）。',
      icon: 'pro.mira/assets/icon.png',
      permissions: [],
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
            surfaces: ['desktop', 'web'],
            status: true,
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
                scenario: { type: 'string', enum: ['general'] },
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
console.log('Generated plugin.json (right-rail app, no session scope)');
