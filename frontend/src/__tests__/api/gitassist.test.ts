import { describe, expect, it, vi } from 'vitest'

// 在 wailsjs 绑定边界打桩：api 包装层的职责是透传参数（sessionId 在前，供后端
// 按会话实际 PTY 目标在 WSL 发行版内执行 git）。
const { repoInfoBinding, listBranchesBinding, switchBranchBinding, summarizeDiffBinding, commitAllBinding, commitStagedBinding, pushBinding } =
  vi.hoisted(() => ({
    repoInfoBinding: vi.fn(),
    listBranchesBinding: vi.fn(),
    switchBranchBinding: vi.fn(),
    summarizeDiffBinding: vi.fn(),
    commitAllBinding: vi.fn(),
    commitStagedBinding: vi.fn(),
    pushBinding: vi.fn(),
  }))

vi.mock('../../../wailsjs/go/gitassist/Service', () => ({
  RepoInfo: repoInfoBinding,
  ListBranches: listBranchesBinding,
  SwitchBranch: switchBranchBinding,
  SummarizeDiff: summarizeDiffBinding,
  CommitAll: commitAllBinding,
  CommitStaged: commitStagedBinding,
  Push: pushBinding,
}))

import {
  commitAll,
  commitStaged,
  getRepoInfo,
  listBranches,
  push,
  summarizeDiff,
  switchBranch,
} from '../../api/gitassist'

describe('api.gitassist（sessionId 透传：WSL 会话按实际发行版执行 git）', () => {
  it('读取仓库状态与分支列表：sessionId 在 workDir 之前透传', async () => {
    const status = { isGitRepo: true, branch: 'main', upstream: '', ahead: 0, behind: 0, staged: 0, unstaged: 0, untracked: 0, remoteUrl: '' }
    repoInfoBinding.mockResolvedValueOnce(status)
    listBranchesBinding.mockResolvedValueOnce([{ name: 'main', current: true }])

    await expect(getRepoInfo('s1', '/mnt/d/repo')).resolves.toEqual(status)
    await expect(listBranches('s1', '/mnt/d/repo')).resolves.toEqual([{ name: 'main', current: true }])

    expect(repoInfoBinding).toHaveBeenCalledWith('s1', '/mnt/d/repo')
    expect(listBranchesBinding).toHaveBeenCalledWith('s1', '/mnt/d/repo')
  })

  it('切换 / 总结 / 提交 / 推送：sessionId、workDir 与业务参数顺序透传', async () => {
    switchBranchBinding.mockResolvedValueOnce(undefined)
    summarizeDiffBinding.mockResolvedValueOnce('feat: x')
    commitAllBinding.mockResolvedValueOnce(undefined)
    commitStagedBinding.mockResolvedValueOnce(undefined)
    pushBinding.mockResolvedValueOnce('推送成功')

    await switchBranch('s1', 'D:\\repo', 'dev')
    await expect(summarizeDiff('s1', 'D:\\repo')).resolves.toBe('feat: x')
    await commitAll('s1', 'D:\\repo', 'feat: x\n\n- a: b')
    await commitStaged('s1', 'D:\\repo', 'chore: y')
    await expect(push('s1', 'D:\\repo')).resolves.toBe('推送成功')

    expect(switchBranchBinding).toHaveBeenCalledWith('s1', 'D:\\repo', 'dev')
    expect(summarizeDiffBinding).toHaveBeenCalledWith('s1', 'D:\\repo')
    expect(commitAllBinding).toHaveBeenCalledWith('s1', 'D:\\repo', 'feat: x\n\n- a: b')
    expect(commitStagedBinding).toHaveBeenCalledWith('s1', 'D:\\repo', 'chore: y')
    expect(pushBinding).toHaveBeenCalledWith('s1', 'D:\\repo')
  })

  it('绑定失败时原样抛出（组件层展示错误文案）', async () => {
    repoInfoBinding.mockRejectedValueOnce(new Error('git status 失败: boom'))
    await expect(getRepoInfo('s1', '/mnt/d/repo')).rejects.toThrow('boom')
  })
})
