import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import CliLauncher from '../../components/lobby/CliLauncher.vue';
import {
  AGY_NATIVE_PRESET_REF,
  AGY_NATIVE_PROVIDER_REF,
  KNOWN_CLI_TYPES,
  OPENCODE_GLOBAL_PRESET_REF,
  type LaunchSettings,
} from '../../lib/contract';

const settings: LaunchSettings = {
  workdirs: [{ path: '/workspace', label: 'Workspace' }, { path: '/repo', label: 'Repository' }],
  shells: [{ path: '/bin/zsh', label: 'Zsh' }],
  clis: KNOWN_CLI_TYPES.map((cliType) => ({
    cliType,
    providers: [{ ref: 'a', label: 'A', defaultModel: 'model-a' }, { ref: 'b', label: 'B' }, { ref: 'unused', label: 'Unused' }],
    presets: cliType === 'opencode' ? [{ ref: 'global', label: 'Global' }] : [
      { ref: `${cliType}/a`, label: 'Daily', providerRef: 'a', modelRef: 'model-a' },
      { ref: `${cliType}/b`, label: 'Daily', providerRef: 'b', modelRef: 'model-b' },
    ],
    defaults: cliType === 'pi' ? { providerRef: 'a', presetRef: 'pi/a', shellRef: '/bin/zsh' } : undefined,
  })),
};

function render(catalog?: LaunchSettings) {
  return mount(CliLauncher, { props: {
    availability: KNOWN_CLI_TYPES.map((cliType) => ({ cliType, available: true })), launching: null, settings: catalog,
  } });
}

describe('CliLauncher', () => {
  it('keeps a deliberate choice of host defaults during background sync and only sends explicit refs', async () => {
    const wrapper = render(settings);
    await wrapper.get('.cli-card:nth-child(4)').trigger('click');
    await wrapper.get('[name=workdir]').setValue('');
    await wrapper.get('[name=shellRef]').setValue('');
    await wrapper.setProps({ settings: structuredClone(settings), refreshingSettings: true });
    expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeDefined();
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('launch')).toBeUndefined();
    await wrapper.setProps({ refreshingSettings: false });
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('launch')?.[0]).toEqual([{ cliType: 'pi', providerRef: 'a', presetRef: 'pi/a' }]);
  });

  it('surfaces sync failures and explains when the selected directory was removed', async () => {
    const wrapper = render(settings);
    await wrapper.get('.cli-card:nth-child(4)').trigger('click');
    await wrapper.get('[name=workdir]').setValue('/repo');
    await wrapper.setProps({ syncError: true });
    expect(wrapper.get('[role=alert]').text()).toContain('未能同步配置');
    await wrapper.setProps({
      syncError: false,
      settings: { ...settings, workdirs: settings.workdirs.slice(0, 1) },
    });
    expect(wrapper.get('[role=status]').text()).toContain('原选项已失效');
    expect(wrapper.get<HTMLSelectElement>('[name=workdir]').element.value).toBe('/workspace');
  });

  it('opens a choice-only form for each supported CLI', async () => {
    const wrapper = render(settings);
    const cards = wrapper.findAll('.cli-card');
    expect(cards).toHaveLength(5);
    for (const card of cards) {
      await card.trigger('click');
      expect(card.attributes('aria-pressed')).toBe('true');
      expect(wrapper.get('form').find('input').exists()).toBe(false);
      expect(wrapper.get('select[name=workdir]').text()).toContain('Repository · /repo');
    }
  });

  it('scopes choices to the provider, resets overrides, and submits refs rather than labels', async () => {
    const wrapper = render(settings);
    await wrapper.get('.cli-card:nth-child(4)').trigger('click'); // Pi
    const select = (name: string) => wrapper.get<HTMLSelectElement>(`select[name=${name}]`);
    expect(select('presetRef').element.value).toBe('pi/a');
    expect(select('modelRef').text()).toContain('跟随终端预设 · model-a');
    await select('modelRef').setValue('model-a');
    await select('workdir').setValue('/repo');
    await select('providerRef').setValue('b');
    expect(select('presetRef').element.value).toBe('pi/b');
    expect(select('presetRef').find('[value="pi/a"]').exists()).toBe(false);
    expect(select('modelRef').element.value).toBe('');
    expect(select('modelRef').text()).not.toContain('model-a');
    await wrapper.get('form').trigger('submit');
    const base = { cliType: 'pi', workdir: '/repo', providerRef: 'b', presetRef: 'pi/b', shellRef: '/bin/zsh' };
    expect(wrapper.emitted('launch')?.[0]).toEqual([base]);
    await select('modelRef').setValue('model-b');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('launch')?.[1]).toEqual([{ ...base, modelRef: 'model-b' }]);
    await select('providerRef').setValue('unused');
    expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeDefined();
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('launch')).toHaveLength(2);
  });

  it('keeps unscoped OpenCode presets available after selecting a provider', async () => {
    const wrapper = render(settings);
    await wrapper.get('.cli-card:nth-child(2)').trigger('click');
    await wrapper.get('[name=presetRef]').setValue('global');
    await wrapper.get('[name=providerRef]').setValue('b');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('launch')?.[0]).toEqual([{ cliType: 'opencode', workdir: '/workspace', providerRef: 'b', presetRef: 'global', shellRef: '/bin/zsh' }]);
  });

  it('shows inherited defaults even when the host does not list those refs as choices', async () => {
    const wrapper = render({ ...settings, clis: settings.clis.map((cli) => ({ ...cli,
      defaults: { presetRef: 'private-preset', shellRef: '/custom/shell' },
    })) });
    await wrapper.get('.cli-card:nth-child(4)').trigger('click');
    for (const [field, ref] of [['presetRef', 'private-preset'], ['shellRef', '/custom/shell']]) {
      expect(wrapper.get<HTMLSelectElement>(`[name=${field}]`).element.selectedOptions[0].text).toContain(ref);
    }
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('launch')?.[0]).toEqual([{ cliType: 'pi', workdir: '/workspace' }]);
  });

  it('falls back to a CLI-only request if the host stops advertising settings', async () => {
    const wrapper = render(settings);
    await wrapper.get('.cli-card:nth-child(4)').trigger('click');
    await wrapper.setProps({ settings: undefined });
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('launch')?.[0]).toEqual([{ cliType: 'pi' }]);
  });

  it('auto-selects the first provider with presets, scopes presets, and picks the first available shell when defaults are absent', async () => {
    const noDefaultsSettings: LaunchSettings = {
      workdirs: [{ path: '/workspace', label: 'Workspace' }],
      shells: [{ path: '/bin/zsh', label: 'Zsh' }, { path: '/bin/bash', label: 'Bash' }],
      clis: KNOWN_CLI_TYPES.map((cliType) => ({
        cliType,
        providers: [
          { ref: 'empty-prov', label: 'Empty Provider' },
          { ref: 'prov-1', label: 'Provider 1', defaultModel: 'm-1' },
          { ref: 'prov-2', label: 'Provider 2', defaultModel: 'm-2' },
        ],
        presets: [
          { ref: `${cliType}/p1`, label: 'P1 Preset', providerRef: 'prov-1', modelRef: 'm-1' },
          { ref: `${cliType}/p2`, label: 'P2 Preset', providerRef: 'prov-2', modelRef: 'm-2' },
        ],
      })),
    };
    const wrapper = render(noDefaultsSettings);
    await wrapper.get('.cli-card:nth-child(1)').trigger('click'); // Claude Code
    const select = (name: string) => wrapper.get<HTMLSelectElement>(`select[name=${name}]`);
    expect(select('providerRef').element.value).toBe('prov-1');
    expect(select('presetRef').element.value).toBe('claudecode/p1');
    expect(select('presetRef').find('[value="claudecode/p2"]').exists()).toBe(false);
    expect(select('shellRef').element.value).toBe('/bin/zsh');
  });

  it('supports Pi Login provider and scoped login presets', async () => {
    const piLoginSettings: LaunchSettings = {
      workdirs: [{ path: '/workspace', label: 'Workspace' }],
      shells: [{ path: '/bin/zsh', label: 'Zsh' }],
      clis: KNOWN_CLI_TYPES.map((cliType) => ({
        cliType,
        providers: cliType === 'pi' ? [
          { ref: 'openai-main', label: 'OpenAI Main' },
          { ref: 'pi-login/anthropic', label: 'Anthropic · 登录认证 (Pi)', kind: 'pi-login' },
        ] : [],
        presets: cliType === 'pi' ? [
          { ref: 'openai-main/default', label: 'Default', providerRef: 'openai-main', modelRef: 'gpt-5' },
          { ref: 'pi-login/anthropic/sonnet', label: 'Sonnet Login', providerRef: 'pi-login/anthropic', modelRef: 'claude-sonnet' },
        ] : [],
      })),
    };
    const wrapper = render(piLoginSettings);
    await wrapper.get('.cli-card:nth-child(4)').trigger('click'); // Pi
    const select = (name: string) => wrapper.get<HTMLSelectElement>(`select[name=${name}]`);
    await select('providerRef').setValue('pi-login/anthropic');
    expect(select('presetRef').element.value).toBe('pi-login/anthropic/sonnet');
    expect(select('presetRef').find('[value="openai-main/default"]').exists()).toBe(false);
    expect(wrapper.find('select[name=modelRef]').exists()).toBe(false);
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('launch')?.[0]).toEqual([{
      cliType: 'pi',
      workdir: '/workspace',
      providerRef: 'pi-login/anthropic',
      presetRef: 'pi-login/anthropic/sonnet',
      shellRef: '/bin/zsh',
    }]);
  });

  it('defaults Agy to native auth with hidden model override, and toggles cleanly with OpenAI gateway', async () => {
    const agySettings: LaunchSettings = {
      workdirs: [{ path: '/workspace', label: 'Workspace' }],
      shells: [{ path: '/bin/zsh', label: 'Zsh' }],
      clis: KNOWN_CLI_TYPES.map((cliType) => ({
        cliType,
        providers: cliType === 'agy' ? [
          { ref: AGY_NATIVE_PROVIDER_REF, label: '使用 agy 本机认证' },
          { ref: 'openai-gw', label: 'OpenAI Gateway', defaultModel: 'gpt-4o' },
        ] : [],
        presets: cliType === 'agy' ? [
          { ref: AGY_NATIVE_PRESET_REF, label: 'agy 默认模型', providerRef: AGY_NATIVE_PROVIDER_REF },
          { ref: 'openai-gw/fast', label: 'Fast', providerRef: 'openai-gw', modelRef: 'gpt-4o-mini' },
        ] : [],
      })),
    };
    const wrapper = render(agySettings);
    await wrapper.get('.cli-card:nth-child(5)').trigger('click'); // Agy
    const select = (name: string) => wrapper.get<HTMLSelectElement>(`select[name=${name}]`);
    expect(select('providerRef').element.value).toBe(AGY_NATIVE_PROVIDER_REF);
    expect(select('presetRef').element.value).toBe(AGY_NATIVE_PRESET_REF);
    expect(wrapper.find('select[name=modelRef]').exists()).toBe(false);

    await select('providerRef').setValue('openai-gw');
    expect(select('presetRef').element.value).toBe('openai-gw/fast');
    expect(wrapper.find('select[name=modelRef]').exists()).toBe(true);

    await select('providerRef').setValue(AGY_NATIVE_PROVIDER_REF);
    expect(select('presetRef').element.value).toBe(AGY_NATIVE_PRESET_REF);
    expect(wrapper.find('select[name=modelRef]').exists()).toBe(false);
  });

  it('hides provider select for OpenCode when providers is empty and defaults to global preset', async () => {
    const ocSettings: LaunchSettings = {
      workdirs: [{ path: '/workspace', label: 'Workspace' }],
      shells: [{ path: '/bin/zsh', label: 'Zsh' }],
      clis: KNOWN_CLI_TYPES.map((cliType) => ({
        cliType,
        providers: [],
        presets: cliType === 'opencode' ? [
          { ref: OPENCODE_GLOBAL_PRESET_REF, label: '使用全局配置' },
          { ref: 'opencode/work', label: 'Work Preset' },
        ] : [],
      })),
    };
    const wrapper = render(ocSettings);
    await wrapper.get('.cli-card:nth-child(2)').trigger('click'); // OpenCode
    expect(wrapper.find('select[name=providerRef]').exists()).toBe(false);
    const presetSelect = wrapper.get<HTMLSelectElement>('select[name=presetRef]');
    expect(presetSelect.element.value).toBe(OPENCODE_GLOBAL_PRESET_REF);

    await presetSelect.setValue('opencode/work');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('launch')?.[0]).toEqual([{
      cliType: 'opencode',
      workdir: '/workspace',
      presetRef: 'opencode/work',
      shellRef: '/bin/zsh',
    }]);
  });

  it('blocks launch with a clear notice when the selected provider has no matching presets', async () => {
    const wrapper = render(settings);
    await wrapper.get('.cli-card:nth-child(1)').trigger('click'); // Claude Code (no defaults)
    await wrapper.get<HTMLSelectElement>('select[name=providerRef]').setValue('unused');
    expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeDefined();
    expect(wrapper.get('[role=status]').text()).toContain('暂无匹配预设');
    await wrapper.get('form').trigger('submit');
    expect(wrapper.emitted('launch')).toBeUndefined();
  });

  it('emits refresh-settings on sync button click and preserves valid selections when settings expand', async () => {
    const wrapper = render(settings);
    await wrapper.get('.cli-card:nth-child(4)').trigger('click'); // Pi
    await wrapper.get<HTMLSelectElement>('select[name=providerRef]').setValue('b');
    await wrapper.get<HTMLSelectElement>('select[name=workdir]').setValue('/repo');
    await wrapper.get('.settings-refresh').trigger('click');
    expect(wrapper.emitted('refresh-settings')).toHaveLength(1);

    const expanded: LaunchSettings = {
      ...settings,
      workdirs: [...settings.workdirs, { path: '/extra', label: 'Extra' }],
    };
    await wrapper.setProps({ settings: expanded });
    expect(wrapper.get<HTMLSelectElement>('select[name=providerRef]').element.value).toBe('b');
    expect(wrapper.get<HTMLSelectElement>('select[name=presetRef]').element.value).toBe('pi/b');
    expect(wrapper.get<HTMLSelectElement>('select[name=workdir]').element.value).toBe('/repo');
  });

  it('auto-selects newly synced presets when a previously empty provider gains presets', async () => {
    const wrapper = render(settings);
    await wrapper.get('.cli-card:nth-child(1)').trigger('click'); // Claude Code
    await wrapper.get<HTMLSelectElement>('select[name=providerRef]').setValue('unused');
    expect(wrapper.get<HTMLSelectElement>('select[name=presetRef]').element.value).toBe('');
    expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeDefined();

    const synced: LaunchSettings = {
      ...settings,
      clis: settings.clis.map((cli) => cli.cliType === 'claudecode' ? {
        ...cli,
        presets: [...cli.presets, { ref: 'claudecode/unused-1', label: 'Unused Daily', providerRef: 'unused', modelRef: 'model-u' }],
      } : cli),
    };
    await wrapper.setProps({ settings: synced });
    expect(wrapper.get<HTMLSelectElement>('select[name=providerRef]').element.value).toBe('unused');
    expect(wrapper.get<HTMLSelectElement>('select[name=presetRef]').element.value).toBe('claudecode/unused-1');
    expect(wrapper.get('button[type=submit]').attributes('disabled')).toBeUndefined();
  });

  it('hides unlisted host default preset option when switching to a different provider', async () => {
    const unlistedDefaultSettings: LaunchSettings = {
      ...settings,
      clis: settings.clis.map((cli) => cli.cliType === 'pi' ? {
        ...cli,
        defaults: { providerRef: 'a', presetRef: 'private-preset', shellRef: '/bin/zsh' },
      } : cli),
    };
    const wrapper = render(unlistedDefaultSettings);
    await wrapper.get('.cli-card:nth-child(4)').trigger('click'); // Pi
    const presetSelect = wrapper.get<HTMLSelectElement>('select[name=presetRef]');
    expect(presetSelect.text()).toContain('private-preset');

    await wrapper.get<HTMLSelectElement>('select[name=providerRef]').setValue('b');
    expect(presetSelect.element.value).toBe('pi/b');
    expect(presetSelect.find('option[value=""]').exists()).toBe(false);
    expect(presetSelect.text()).not.toContain('private-preset');
  });
});
