import { SvgIcon } from "../shared/feature-badges";

export interface FeatureFacetOption {
  id: string;
  label: string;
  count: number;
  selected: boolean;
  title: string | null;
  dot: boolean;
}

export interface FeatureFacetGroup {
  id: string;
  label: string;
  selectedCount: number;
  collapsed: boolean;
  options: readonly FeatureFacetOption[];
}

export interface FeatureFacetsProps {
  groups: readonly FeatureFacetGroup[];
  onToggleGroup: (groupId: string) => void;
  onToggleOption: (groupId: string, optionId: string, checked: boolean) => void;
  t?: (text: string) => string;
}

const identity = (text: string) => text;

export function FeatureFacets({
  groups,
  onToggleGroup,
  onToggleOption,
  t = identity,
}: FeatureFacetsProps) {
  return (
    <>
      {groups.map((group) => (
        <div
          key={group.id}
          className="facet"
          role="group"
          aria-labelledby={`fh-${group.id}`}
        >
          <h3 className="eyebrow fh">
            <button
              type="button"
              className="fh-btn"
              id={`fh-${group.id}`}
              aria-expanded={!group.collapsed}
              data-fkey={`fh:${group.id}`}
              onClick={() => onToggleGroup(group.id)}
            >
              <SvgIcon name="i-chev" className="icon chev" />
              {t(group.label)}
              {group.selectedCount ? (
                <span className="fh-n">{group.selectedCount}</span>
              ) : null}
            </button>
          </h3>
          {!group.collapsed
            ? group.options.map((option) => (
                <label
                  key={option.id}
                  className={
                    "fc" + (option.count || option.selected ? "" : " zero")
                  }
                  title={option.title ? t(option.title) : undefined}
                >
                  <input
                    type="checkbox"
                    checked={option.selected}
                    data-fkey={`f:${group.id}:${option.id}`}
                    onChange={(event) =>
                      onToggleOption(
                        group.id,
                        option.id,
                        event.currentTarget.checked,
                      )
                    }
                  />
                  <span className="lab">
                    {option.dot ? (
                      <span className={`st ${option.id}`}>
                        {t(option.label)}
                      </span>
                    ) : (
                      t(option.label)
                    )}
                  </span>
                  <span className="n">{option.count}</span>
                </label>
              ))
            : null}
        </div>
      ))}
    </>
  );
}
