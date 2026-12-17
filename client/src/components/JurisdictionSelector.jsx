import React, { useMemo, useState } from 'react';

/**
 * 3-Tier Cascading Jurisdiction Selector (Country -> State/Region -> District)
 * Supports searchable country selection grouped by region, localized division labels,
 * cascading state clears, and optional custom district fallback.
 */
export const JurisdictionSelector = ({
  regions = [],
  country,
  stateRegion,
  district,
  onChange,
  disabled = false,
}) => {
  const [countrySearch, setCountrySearch] = useState('');
  const [useCustomDistrict, setUseCustomDistrict] = useState(false);

  const selectedCountryObj = useMemo(() => {
    for (const reg of regions) {
      const match = (reg.countries || []).find((c) => c.name === country);
      if (match) return match;
    }
    return null;
  }, [regions, country]);

  const filteredRegions = useMemo(() => {
    const q = countrySearch.trim().toLowerCase();
    if (!q) return regions;
    return regions
      .map((reg) => ({
        ...reg,
        countries: (reg.countries || []).filter(
          (c) => c.name.toLowerCase().includes(q) || reg.region.toLowerCase().includes(q)
        ),
      }))
      .filter((reg) => reg.countries.length > 0);
  }, [regions, countrySearch]);

  const divisions = selectedCountryObj?.divisions || [];
  const selectedDivisionObj = useMemo(
    () => divisions.find((d) => d.name === stateRegion) || null,
    [divisions, stateRegion]
  );
  const districts = selectedDivisionObj?.districts || [];

  const divisionLabel = selectedCountryObj?.divisionLabel || 'State / Region';
  const districtLabel = selectedCountryObj?.districtLabel || 'District / Constituency';

  const handleCountryChange = (newCountry) => {
    setUseCustomDistrict(false);
    onChange({
      country: newCountry,
      stateRegion: '',
      district: '',
    });
  };

  const handleStateChange = (newState) => {
    setUseCustomDistrict(false);
    onChange({
      country,
      stateRegion: newState,
      district: '',
    });
  };

  const handleDistrictChange = (newDistrict) => {
    onChange({
      country,
      stateRegion,
      district: newDistrict,
    });
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '14px' }}>
      {/* Level 1: Country (Searchable & Grouped by Region) */}
      <div className="ls-form-group" style={{ marginBottom: 0 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
          <label className="ls-label" htmlFor="jur-country" style={{ marginBottom: 0 }}>
            1. Country *
          </label>
          <input
            type="text"
            placeholder="Filter countries..."
            value={countrySearch}
            onChange={(e) => setCountrySearch(e.target.value)}
            disabled={disabled}
            aria-label="Filter countries"
            style={{
              height: '28px',
              fontSize: '12px',
              padding: '0 10px',
              borderRadius: '9999px',
              border: '1px solid #cbd5e1',
              width: '170px',
              backgroundColor: '#ffffff',
            }}
          />
        </div>
        <div style={{ position: 'relative' }}>
          <select
            id="jur-country"
            className="ls-select"
            value={country}
            onChange={(e) => handleCountryChange(e.target.value)}
            disabled={disabled}
            style={{ paddingRight: '34px' }}
          >
            <option value="">Select Country...</option>
            {filteredRegions.map((reg) => (
              <optgroup key={reg.region} label={reg.region}>
                {(reg.countries || []).map((c) => (
                  <option key={c.code} value={c.name}>
                    {c.name}
                  </option>
                ))}
              </optgroup>
            ))}
          </select>
          <i
            className="ri-arrow-down-s-line"
            style={{
              position: 'absolute',
              right: '12px',
              top: '50%',
              transform: 'translateY(-50%)',
              color: '#64748b',
              pointerEvents: 'none',
            }}
          />
        </div>
      </div>

      {/* Level 2 & Level 3 Grid */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(230px, 1fr))', gap: '14px' }}>
        {/* Level 2: State / Province / Prefecture / Region */}
        <div className="ls-form-group" style={{ marginBottom: 0 }}>
          <label className="ls-label" htmlFor="jur-state">
            2. {divisionLabel} *
          </label>
          <div style={{ position: 'relative' }}>
            <select
              id="jur-state"
              className="ls-select"
              value={stateRegion}
              onChange={(e) => handleStateChange(e.target.value)}
              disabled={disabled || !country}
              style={{
                paddingRight: '34px',
                backgroundColor: !country ? '#f8fafc' : '#ffffff',
              }}
            >
              <option value="">
                {country ? `Select ${divisionLabel}...` : 'Choose Country first'}
              </option>
              {divisions.map((div) => (
                <option key={div.name} value={div.name}>
                  {div.name}
                </option>
              ))}
            </select>
            <i
              className="ri-arrow-down-s-line"
              style={{
                position: 'absolute',
                right: '12px',
                top: '50%',
                transform: 'translateY(-50%)',
                color: '#64748b',
                pointerEvents: 'none',
              }}
            />
          </div>
        </div>

        {/* Level 3: District / Constituency / Precinct */}
        <div className="ls-form-group" style={{ marginBottom: 0 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '6px' }}>
            <label className="ls-label" htmlFor="jur-district" style={{ marginBottom: 0 }}>
              3. {districtLabel} *
            </label>
            {stateRegion && !disabled && (
              <button
                type="button"
                onClick={() => {
                  const next = !useCustomDistrict;
                  setUseCustomDistrict(next);
                  handleDistrictChange('');
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#6d28d9',
                  fontSize: '12px',
                  fontWeight: 600,
                  cursor: 'pointer',
                  padding: 0,
                }}
              >
                {useCustomDistrict ? 'Use Preset List' : 'Custom Precinct'}
              </button>
            )}
          </div>

          {useCustomDistrict ? (
            <input
              id="jur-district"
              type="text"
              className="ls-input"
              placeholder={`Enter custom ${districtLabel.toLowerCase()}...`}
              value={district}
              onChange={(e) => handleDistrictChange(e.target.value)}
              disabled={disabled || !stateRegion}
            />
          ) : (
            <div style={{ position: 'relative' }}>
              <select
                id="jur-district"
                className="ls-select"
                value={district}
                onChange={(e) => handleDistrictChange(e.target.value)}
                disabled={disabled || !stateRegion}
                style={{
                  paddingRight: '34px',
                  backgroundColor: !stateRegion ? '#f8fafc' : '#ffffff',
                }}
              >
                <option value="">
                  {stateRegion ? `Select ${districtLabel}...` : `Choose ${divisionLabel} first`}
                </option>
                {districts.map((dist) => (
                  <option key={dist} value={dist}>
                    {dist}
                  </option>
                ))}
              </select>
              <i
                className="ri-arrow-down-s-line"
                style={{
                  position: 'absolute',
                  right: '12px',
                  top: '50%',
                  transform: 'translateY(-50%)',
                  color: '#64748b',
                  pointerEvents: 'none',
                }}
              />
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
