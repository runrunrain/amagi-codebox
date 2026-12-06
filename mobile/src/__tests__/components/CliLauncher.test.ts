import { describe, expect, it } from 'vitest';
import { mount } from '@vue/test-utils';
import CliLauncher from '../../components/lobby/CliLauncher.vue';
import { KNOWN_CLI_TYPES, type LaunchSettings } from '../../lib/contract';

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
    expect(wrapper.emitted('launch')?.[0]).toEqual([{ cliType: 'opencode', workdir: '/workspace', providerRef: 'b', presetRef: 'global' }]);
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
});
