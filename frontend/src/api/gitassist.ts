/**
 * GitAssist API
 * Encapsulates AI-assisted git commit/push operations
 * Directly wraps wailsjs/go/gitassist/Service
 */

import {
  RepoInfo,
  ListBranches,
  SwitchBranch,
  SummarizeDiff,
  CommitAll,
  CommitStaged,
  Push,
} from '../../wailsjs/go/gitassist/Service';

import { gitassist } from '../../wailsjs/go/models';
import { callApi } from './internal/call';

// Type aliases
export type RepoStatus = gitassist.RepoStatus;
export type BranchInfo = gitassist.BranchInfo;

/**
 * sessionId 是 workDir 所属的终端会话 ID：WSL 会话的 Linux 形态工作目录
 *（/mnt/<盘符>/…、/home/…）由后端据此取该会话实际的 WSL 发行版，并在发行版
 * 内执行 git（宿主 git.exe 无法消费该形态）；Windows 盘符形态与原生会话不受
 * 影响。传空串时 Linux 形态目录会被前置拦截（无会话上下文无法定谳发行版）。
 */
export type GitSessionId = string

/**
 * Get git repo status for a working directory
 */
export function getRepoInfo(sessionId: GitSessionId, workDir: string): Promise<RepoStatus> {
  return callApi('[api.gitassist.getRepoInfo]', () => RepoInfo(sessionId, workDir));
}

/**
 * List local branches
 */
export function listBranches(sessionId: GitSessionId, workDir: string): Promise<BranchInfo[]> {
  return callApi('[api.gitassist.listBranches]', () => ListBranches(sessionId, workDir));
}

/**
 * Switch to another local branch
 */
export function switchBranch(
  sessionId: GitSessionId,
  workDir: string,
  branch: string,
): Promise<void> {
  return callApi('[api.gitassist.switchBranch]', () => SwitchBranch(sessionId, workDir, branch));
}

/**
 * Generate commit message via LLM（后端未配置模型时返回中文错误）
 */
export function summarizeDiff(sessionId: GitSessionId, workDir: string): Promise<string> {
  return callApi('[api.gitassist.summarizeDiff]', () => SummarizeDiff(sessionId, workDir));
}

/**
 * Commit all changes (stage everything then commit)
 */
export function commitAll(
  sessionId: GitSessionId,
  workDir: string,
  message: string,
): Promise<void> {
  return callApi('[api.gitassist.commitAll]', () => CommitAll(sessionId, workDir, message));
}

/**
 * Commit only staged changes
 */
export function commitStaged(
  sessionId: GitSessionId,
  workDir: string,
  message: string,
): Promise<void> {
  return callApi('[api.gitassist.commitStaged]', () => CommitStaged(sessionId, workDir, message));
}

/**
 * Push to upstream, returns summary text
 */
export function push(sessionId: GitSessionId, workDir: string): Promise<string> {
  return callApi('[api.gitassist.push]', () => Push(sessionId, workDir));
}
