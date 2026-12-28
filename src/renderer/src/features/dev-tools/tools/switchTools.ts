import { DEV_SWITCHES, type DevSwitch, type DevToolArgs } from '@shared/types/devTools';
import { findChosenModel, useAgentSettingsStore } from '@/stores/agentSettingsStore';
import type { DevTool } from './devTool';
import { setDevSwitch, useDevToolsStore } from '../devToolsStore';
import { DEV_SWITCH_WORDS } from '../switches/devSwitches';

/** Main starts a run only if a model is chosen, so the scripted model needs a name too. */
function chooseScriptedModelIfNone(): void {
  const { provider, modelsByProvider, setModelForActiveProvider } =
    useAgentSettingsStore.getState();
  if (findChosenModel(modelsByProvider, provider) === null) setModelForActiveProvider('scripted');
}

/** Sets the switch to `args.isOn`. Without it, turns the switch off if it is on, and on if off. */
async function flipSwitch(name: DevSwitch, args: DevToolArgs): Promise<string> {
  const isOn =
    typeof args.isOn === 'boolean' ? args.isOn : !useDevToolsStore.getState().switches[name];
  await setDevSwitch(name, isOn);
  if (name === 'scriptedModel' && isOn) chooseScriptedModelIfNone();
  return `${DEV_SWITCH_WORDS[name].label} is ${isOn ? 'on' : 'off'}`;
}

export const SWITCH_TOOLS: DevTool[] = DEV_SWITCHES.map((name) => ({
  id: name,
  group: 'Switches',
  label: DEV_SWITCH_WORDS[name].label,
  description: DEV_SWITCH_WORDS[name].description,
  switch: name,
  run: (args) => flipSwitch(name, args),
}));
