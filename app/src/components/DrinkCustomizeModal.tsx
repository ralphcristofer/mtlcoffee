import { useEffect } from 'react'
import { allowsNoMilk, formatPrice, ICE_LEVELS, MILK_CHOICES } from '../lib/format'
import './DrinkCustomizeModal.css'

export interface CupModifiers {
  milk_choice: string | null
  ice_level: string | null
}

interface DrinkCustomizeModalProps {
  itemName: string
  unitPriceCents: number
  isIced: boolean
  milkChoicesEnabled: boolean
  cups: CupModifiers[]
  applyToAll: boolean
  confirmLabel: string
  saving?: boolean
  onToggleApplyToAll: (checked: boolean) => void
  onUpdateCup: (index: number, patch: Partial<CupModifiers>) => void
  onCancel: () => void
  onConfirm: () => void
}

export function DrinkCustomizeModal({
  itemName,
  unitPriceCents,
  isIced,
  milkChoicesEnabled,
  cups,
  applyToAll,
  confirmLabel,
  saving = false,
  onToggleApplyToAll,
  onUpdateCup,
  onCancel,
  onConfirm,
}: DrinkCustomizeModalProps) {
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !saving) {
        onCancel()
      }
    }
    window.addEventListener('keydown', onKeyDown)
    return () => window.removeEventListener('keydown', onKeyDown)
  }, [onCancel, saving])

  const showNoMilk = allowsNoMilk(itemName)
  const visibleCups = applyToAll ? [cups[0]] : cups

  return (
    <div
      className="modal-backdrop"
      role="dialog"
      aria-modal="true"
      aria-label={`Customize ${itemName}`}
      onClick={(e) => {
        if (e.target === e.currentTarget && !saving) onCancel()
      }}
    >
      <div className="card modal-card stack">
        <div className="row-between">
          <div>
            <h2>{itemName}</h2>
            <p className="muted" style={{ fontSize: '0.875rem' }}>
              {formatPrice(unitPriceCents)} each · Qty {cups.length}
            </p>
          </div>
          <strong className="mono">{formatPrice(unitPriceCents * cups.length)}</strong>
        </div>

        {cups.length > 1 && (
          <label className="apply-all-toggle row">
            <input
              type="checkbox"
              checked={applyToAll}
              disabled={saving}
              onChange={(e) => onToggleApplyToAll(e.target.checked)}
            />
            <span>Apply same options to all {cups.length} cups</span>
          </label>
        )}

        <div className="stack-sm customize-list">
          {visibleCups.map((cup, idx) => {
            const rowLabel =
              cups.length === 1
                ? itemName
                : applyToAll
                  ? `All ${cups.length} cups`
                  : `${itemName} #${idx + 1}`

            return (
              <div key={idx} className="customize-cup-row stack-sm">
                {cups.length > 1 && (
                  <span className="customize-cup-label">{rowLabel}</span>
                )}

                {milkChoicesEnabled && (
                  <div className="modifier-group">
                    <span className="modifier-sublabel muted">Milk</span>
                    <div
                      className="milk-pills"
                      role="radiogroup"
                      aria-label={`${rowLabel} milk choice`}
                    >
                      {showNoMilk && (
                        <button
                          type="button"
                          role="radio"
                          aria-checked={cup.milk_choice === null}
                          className={`milk-pill ${cup.milk_choice === null ? 'active' : ''}`}
                          disabled={saving}
                          onClick={() => onUpdateCup(idx, { milk_choice: null })}
                        >
                          No Milk
                        </button>
                      )}
                      {MILK_CHOICES.map((milk) => (
                        <button
                          key={milk}
                          type="button"
                          role="radio"
                          aria-checked={cup.milk_choice === milk}
                          className={`milk-pill ${cup.milk_choice === milk ? 'active' : ''}`}
                          disabled={saving}
                          onClick={() => onUpdateCup(idx, { milk_choice: milk })}
                        >
                          {milk}
                        </button>
                      ))}
                    </div>
                  </div>
                )}

                {isIced && (
                  <div className="modifier-group">
                    <span className="modifier-sublabel muted">Ice Level</span>
                    <div
                      className="milk-pills"
                      role="radiogroup"
                      aria-label={`${rowLabel} ice level`}
                    >
                      {ICE_LEVELS.map((ice) => (
                        <button
                          key={ice}
                          type="button"
                          role="radio"
                          aria-checked={cup.ice_level === ice}
                          className={`milk-pill ${cup.ice_level === ice ? 'active' : ''}`}
                          disabled={saving}
                          onClick={() => onUpdateCup(idx, { ice_level: ice })}
                        >
                          {ice}
                        </button>
                      ))}
                    </div>
                  </div>
                )}
              </div>
            )
          })}
        </div>

        <div className="row-between">
          <button type="button" className="btn" disabled={saving} onClick={onCancel}>
            Cancel
          </button>
          <button type="button" className="btn btn-primary" disabled={saving} onClick={onConfirm}>
            {saving ? 'Saving...' : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  )
}
