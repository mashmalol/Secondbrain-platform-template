import { HugeiconsIcon } from '@hugeicons/react';
import { Key01Icon } from '@hugeicons/core-free-icons';
import { useSettings } from '../hooks/useSettings';
import { Modal } from './ui/Modal';
import { ProviderForm } from './ProviderForm';
import { APP_NAME } from '../lib/config';

export function KeyDialog() {
  const { keyDialog, closeKeyDialog } = useSettings();

  return (
    <Modal
      open={keyDialog.open}
      onClose={closeKeyDialog}
      title="Connect a model"
      description={`${APP_NAME} is static and local-first. Connect OpenRouter, pick a model, and paste your key.`}
      wide
    >
      {keyDialog.reason ? (
        <div className="callout callout--accent" style={{ marginBottom: 16 }}>
          <HugeiconsIcon icon={Key01Icon} size={15} strokeWidth={2} />
          <span>{keyDialog.reason}</span>
        </div>
      ) : null}
      <ProviderForm requireKey compact onSaved={closeKeyDialog} />
    </Modal>
  );
}
