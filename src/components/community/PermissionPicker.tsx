"use client";

import {
  ACTIVE_EVENT_HELPER_PERMISSIONS,
  PERMISSION_DESCRIPTIONS,
  PERMISSION_LABELS,
  type EventHelperPermission,
} from "@/lib/community/permissions";

type Props = {
  idPrefix: string;
  options: readonly EventHelperPermission[];
  value: readonly EventHelperPermission[];
  onChange: (next: EventHelperPermission[]) => void;
  disabled?: boolean;
};

export function PermissionPicker({ idPrefix, options, value, onChange, disabled }: Props) {
  if (options.length === 0) {
    return <p className="text-sm text-content-muted">You have no permissions that can be granted.</p>;
  }

  function toggle(permission: EventHelperPermission) {
    if (value.includes(permission)) {
      onChange(value.filter((item) => item !== permission));
    } else {
      onChange([...value, permission]);
    }
  }

  return (
    <fieldset disabled={disabled} className="space-y-2">
      <legend className="sr-only">Helper permissions</legend>
      {options.map((permission) => {
        const id = `${idPrefix}-${permission}`;
        const availableNow = ACTIVE_EVENT_HELPER_PERMISSIONS.includes(permission);
        return (
          <label key={permission} htmlFor={id} className="flex cursor-pointer items-start gap-3 rounded-lg border border-border bg-surface-raised/40 p-3">
            <input
              id={id}
              type="checkbox"
              checked={value.includes(permission)}
              onChange={() => toggle(permission)}
              className="mt-0.5 h-4 w-4 accent-[var(--brand)]"
            />
            <span>
              <span className="block text-sm font-medium text-content">{PERMISSION_LABELS[permission]}</span>
              <span className="mt-0.5 block text-xs leading-relaxed text-content-muted">
                {PERMISSION_DESCRIPTIONS[permission]}
                {availableNow ? null : " No tool is available for this in the current phase."}
              </span>
            </span>
          </label>
        );
      })}
    </fieldset>
  );
}
