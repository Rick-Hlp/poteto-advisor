#!/usr/bin/env node
// Generates plugin.json from single-source metadata.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const manifest = {
  name: 'poteto-advisor',
  version: '0.5.1',
  description: 'Mira right-rail prompt advisor that fills your composer without auto-sending. Syncs live drafts across sessions, Bot DMs, and group chats; offers stuck diagnosis, draft polish with stacked or wide side-by-side compare, one-click replace and conflict-safe undo, dynamic read-only rule audits, hot-reloaded .md strategies, pinned/follow/custom models with global search, cross-session write guards, and offline copy fallback. Derived from pstack (MIT, Lauren Tan 2026).',
  author: { name: 'Rick' },
  license: 'MIT',
  keywords: ['poteto', 'pstack', 'advisor', 'prompt', 'draft', 'rewrite', 'reframe', 'sharpen', 'audit'],
  extensions: {
    'pro.mira': {
      apiVersion: 1,
      displayName: 'Poteto Advisor',
      displayNameZh: '土豆参谋',
      descriptionZh: 'Mira 右侧栏提问参谋与提示词编辑器，全程只回填不自动发送。随工作会话、Bot 私聊与群聊切换自动同步草稿和最近上文；提供卡壳诊断、草稿改写（默认整宽上下排、宽屏可左右对比、一键回填与防覆盖撤销）及随当前窗口动态切换范围的只读规则体检；支持外置 .md 策略热切换、固定/跟随/临时模型与全局搜索、跨会话防错写、手改草稿冲突保护与离线复制兜底。含 pstack MIT 许可（Lauren Tan 2026）。',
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
