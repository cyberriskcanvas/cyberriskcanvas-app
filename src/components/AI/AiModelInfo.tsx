import { useEffect, useState } from 'react';
import { getAiAvailability } from '@/actions/ai';
import { useAiT } from '@/i18n/ai';

export function useAiAvailability() {
  const [config, setConfig] = useState<Awaited<ReturnType<typeof getAiAvailability>>>();
  useEffect(() => {
    let active = true;
    getAiAvailability().then((result) => { if (active) setConfig(result); })
      .catch(() => { if (active) setConfig(null); });
    return () => { active = false; };
  }, []);
  return config;
}

export function AiModelInfo({ config, context, light = false }: { config: ReturnType<typeof useAiAvailability>; context: string; light?: boolean }) {
  const t = useAiT();
  return <div className={`space-y-1 break-words text-xs ${light ? 'text-[#6b6460]' : 'text-gray-400'}`}>
    <p>{config
      ? t.model(config.provider === 'anthropic' ? t.provider : t.privateModel, config.model)
      : config === null ? t.unavailable : t.checking}</p>
    {config && <p>{context}</p>}
  </div>;
}
