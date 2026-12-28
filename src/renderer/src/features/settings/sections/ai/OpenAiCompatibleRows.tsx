import { useOpenAiCompatibleModelList } from '@/stores/modelListStore';
import {
  DEFAULT_OPENAI_COMPATIBLE_ADDRESS,
  isLocalServerAddress,
  normalizeOpenAiCompatibleAddress,
  serverHost,
} from '@shared/model-providers/serverAddress';
import type { OpenAiCompatibleModels } from '@shared/types/modelProviders';
import { SettingRow } from '../../SettingRow';
import { ModelCombobox, ModelListResult } from './ModelCombobox';
import { ServerAddressRow, ServerNote } from './ServerAddressRow';

/** This row sets the server's address and says where resume text will be sent. */
export function OpenAiCompatibleAddressRow({
  address,
  onChange,
}: {
  address: string;
  onChange: (address: string) => void;
}) {
  const place = isLocalServerAddress(address)
    ? 'A server on your computer, so your resume text never leaves it.'
    : `A server at ${serverHost(address)}, so your resume text goes there when you ask for something.`;
  return (
    <ServerAddressRow
      label="Server address"
      address={address}
      defaultAddress={DEFAULT_OPENAI_COMPATIBLE_ADDRESS}
      normalize={normalizeOpenAiCompatibleAddress}
      example="192.168.1.50:8080"
      description={`${place} llama.cpp listens on port 8080, LM Studio on 1234, vLLM on 8000.`}
      onChange={onChange}
    />
  );
}

/** Describes a problem with the model list or the chosen model. Returns null if there is none. */
function describeListProblem(
  answer: OpenAiCompatibleModels | null,
  model: string | null,
  host: string
): string | null {
  if (!answer) return null;
  if (!answer.ok) {
    return answer.reason === 'unreachable'
      ? `Nothing answered at ${host}. Check that the server is running, then try again.`
      : `Something at ${host} answered, but with no list of models. Check the address, or type a name.`;
  }
  if (answer.models.length === 0) return 'The server lists no models. Load one, or type a name.';
  return model === null || answer.models.includes(model)
    ? null
    : `The server doesn’t list “${model}”. Pick one of its models, or check the name.`;
}

function describeListed(answer: Extract<OpenAiCompatibleModels, { ok: true }>): string {
  const count = answer.models.length;
  return `${count} ${count === 1 ? 'model' : 'models'} listed by the server`;
}

/**
 * This row sets the server's model. The user can pick from the server's list or type any name,
 * because some servers don't list every model.
 */
export function OpenAiCompatibleModelRow({
  active,
  address,
  model,
  onChange,
}: {
  /** True when AI is on. The model list is only requested then. */
  active: boolean;
  address: string;
  /** The chosen model, or null if none is chosen. */
  model: string | null;
  onChange: (model: string) => void;
}) {
  const { answer, isWaiting, refresh } = useOpenAiCompatibleModelList(active, address);
  const problem = active ? describeListProblem(answer, model, serverHost(address)) : null;

  return (
    <SettingRow
      label="Model"
      description={
        <>
          Models the server lists. Type to search, or to use a name it doesn’t list.
          {problem && <ServerNote tone="warning">{problem}</ServerNote>}
        </>
      }
    >
      <ModelCombobox
        provider="openaiCompatible"
        model={model}
        listed={answer?.ok ? answer.models : []}
        footer={
          !answer || isWaiting ? (
            'Asking the server for its models…'
          ) : (
            <ModelListResult
              words={answer.ok ? describeListed(answer) : 'No list from the server.'}
              actionLabel={answer.ok ? 'Refresh' : 'Try again'}
              onAction={refresh}
            />
          )
        }
        onChange={onChange}
      />
    </SettingRow>
  );
}
