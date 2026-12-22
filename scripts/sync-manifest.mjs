#!/usr/bin/env node
// Generates plugin.json from single-source metadata and src/prompts.mjs.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { SESSION_PROMPTS } from '../src/prompts.mjs';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));

const manifest = {
  name: 'poteto-advisor',
  version: '0.7.6',
  description: 'Diagnose stuck conversations, rewrite drafts, and audit rules read-only in Mira. Fill the composer without sending. An optional macOS, Windows or Linux helper starts at login. Web and phone can use the online host to pick conversations, strategies, models, and context: recent N, all, selected messages, or draft only. Phone uses a touch-friendly layout and falls back to Work Session basics when the host goes offline.',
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
      descriptionZh: '在 Mira 右栏诊断对话卡点、润色草稿、只读体检规则，回填由你确认发送。可选本机助手支持 macOS、Windows、Linux 登录自启。手机竖屏用底部抽屉，和网页一样可借在线主机按分类选对话、切策略和模型，并指定最近 N 条、全部、逐条勾选或仅草稿。主机离线时，手机自动回到当前工作会话的基础模式。',
      icon: 'pro.mira/assets/icon.png',
      cover: 'pro.mira/assets/cover.png',
      screenshots: [
        {
          src: 'pro.mira/assets/cover.png',
          caption: 'Poteto Advisor in the Mira right rail. Diagnose blockers, rewrite drafts, and audit active rules read-only.',
          captionZh: '土豆参谋在 Mira 右栏帮你诊断卡点、改写草稿、只读体检规则。右侧为草稿改写示例。',
        },
        {
          src: 'pro.mira/assets/shot-1-guide.png',
          caption: 'Open from Right Rail › Apps › Plugin Pages. The ? guide walks you through setup and optional helper auto-start on macOS, Windows and Linux.',
          captionZh: '从右栏「应用 › 插件页面」打开，点「?」看上手说明。可选本机助手支持 macOS、Windows、Linux 登录自启。',
        },
        {
          src: 'pro.mira/assets/shot-2-relay.png',
          caption: 'Use the helper on desktop or relay through the online host on web and phone. Offline phones fall back to Work Session basics.',
          captionZh: '桌面运行本机助手，网页与手机可借在线主机使用增强功能。手机适配竖屏触控，主机离线自动退回工作会话基础模式。',
        },
        {
          src: 'pro.mira/assets/shot-3-context.png',
          caption: 'Browse bot DMs, groups, Work Sessions or the lobby. Choose recent N, all, individual messages, or draft only.',
          captionZh: '按 Bot 私聊、群聊、工作会话或大厅切换目标。带入最近 N 条、全部、逐条勾选的消息，或仅使用草稿。',
        },
        {
          src: 'pro.mira/assets/shot-4-tuning.png',
          caption: 'Switch strategies and models. Review read-only audit suggestions for active project, bot, or shared rules.',
          captionZh: '按需切换外置策略、模型、额度和思考深度。只读体检随对话切换项目、Bot 或公共规则范围，给出分类建议。',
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
            surfaces: ['desktop', 'web', 'phone'],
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
