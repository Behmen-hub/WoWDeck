-- ============================================================================
-- WoWDeckBridge.lua (WoWDeckBridge Retail)
-- Author: Behmen
-- Bidirectional Optical Telemetry (234x1 Pixel Strip @ TOPLEFT 0,0) &
-- Dynamic Zero-Collision Runtime Keybinding Allocator (255-Key Pool)
-- Secret-Free Combat Cooldown Tracking for WoW: Retail (11.x / 12.x Midnight)
-- ============================================================================

local MAX_SLOTS = 116
local PROTOCOL_VERSION = 2
local CLIENT_FLAG = 1 -- 0 = Forever, 1 = Retail
local ADDON_DISPLAY_NAME = "WoWDeckBridge Retail"
local ROTATION_SLOTS_PER_FRAME = 4
local ROTATION_HOLD_TICKS = 3 -- 150ms hold time per rotation page / macro half-frame (prevents Nyquist aliasing at ~62ms plugin polling)
local HEARTHSTONE_ITEM_ID = 6948
local MAX_PREFIX_MACROS = 20
local QUESTION_MARK_ICON_ID = 134400
local TOTAL_PIXELS = 242 -- 2 Start Sync + 232 Slot pixels + 6 v2 Extension pixels + 1 XOR Checksum + 1 End Sync
local UPDATE_INTERVAL = 0.05 -- 20 Hz (50ms) smooth sub-second telemetry
local GCD_THRESHOLD = 1.5

local band = bit.band
local bor = bit.bor
local bxor = bit.bxor
local lshift = bit.lshift
local rshift = bit.rshift
local floor = math.floor
local ceil = math.ceil
local min = math.min
local max = math.max
local tonumber = tonumber
local type = type
local pcall = pcall
local GetTime = GetTime
local InCombatLockdown = InCombatLockdown
local issecretvalue = issecretvalue

-- ============================================================================
-- 1. SECRET-SAFE VALUE HELPERS (MIDNIGHT 12.0 ENGINE PROTECTION)
-- ============================================================================

local function SafeNumber(v)
    if v == nil then return 0 end
    if issecretvalue and issecretvalue(v) then return 0 end
    if type(v) ~= "number" then return 0 end
    return v
end

local function SafeBoolean(v, defaultVal)
    if v == nil then return defaultVal end
    if issecretvalue and issecretvalue(v) then return defaultVal end
    if type(v) == "boolean" then return v end
    if type(v) == "number" then return v ~= 0 end
    return defaultVal
end

local function ClampByte(val)
    local n = SafeNumber(val)
    if n <= 0 then return 0 end
    if n >= 255 then return 255 end
    return floor(n)
end

-- ============================================================================
-- 2. ACTION BAR MAPPING (116 STREAM DECK SLOTS)
-- ============================================================================

local ACTION_BAR_BASE_SLOTS = {
    [1] = { baseSlot = 1,   blizzPrefix = "ActionButton" },              -- Index 1..12   -> Slots 1..12
    [2] = { baseSlot = 61,  blizzPrefix = "MultiBarBottomLeftButton" },  -- Index 13..24  -> Slots 61..72
    [3] = { baseSlot = 49,  blizzPrefix = "MultiBarBottomRightButton" }, -- Index 25..36  -> Slots 49..60
    [4] = { baseSlot = 25,  blizzPrefix = "MultiBarRightButton" },       -- Index 37..48  -> Slots 25..36
    [5] = { baseSlot = 37,  blizzPrefix = "MultiBarLeftButton" },        -- Index 49..60  -> Slots 37..48
    [6] = { baseSlot = 145, blizzPrefix = "MultiBar5Button" },           -- Index 61..72  -> Slots 145..156
    [7] = { baseSlot = 157, blizzPrefix = "MultiBar6Button" },           -- Index 73..84  -> Slots 157..168
    [8] = { baseSlot = 169, blizzPrefix = "MultiBar7Button" },           -- Index 85..96  -> Slots 169..180
}

local SD_INDEX_TO_WOW_SLOT = {}
local SD_INDEX_TO_BLIZZ_BTN_NAME = {}

for barIdx = 1, 8 do
    local info = ACTION_BAR_BASE_SLOTS[barIdx]
    for btnIdx = 1, 12 do
        local sdIndex = (barIdx - 1) * 12 + btnIdx
        SD_INDEX_TO_WOW_SLOT[sdIndex] = info.baseSlot + (btnIdx - 1)
        SD_INDEX_TO_BLIZZ_BTN_NAME[sdIndex] = info.blizzPrefix .. btnIdx
    end
end

local function GetEffectiveWoWSlot(sdIndex)
    if sdIndex >= 1 and sdIndex <= 12 then
        local page = GetActionBarPage and SafeNumber(GetActionBarPage()) or 1
        local bonus = GetBonusBarOffset and SafeNumber(GetBonusBarOffset()) or 0
        if page < 1 then page = 1 end
        if page == 1 and bonus > 0 then
            return (bonus + 5) * 12 + sdIndex
        elseif page > 1 then
            return (page - 1) * 12 + sdIndex
        end
        return sdIndex
    end
    return SD_INDEX_TO_WOW_SLOT[sdIndex]
end

local function GetStanceButton(stanceIndex)
    return _G["StanceButton" .. stanceIndex]
        or _G["ShapeshiftButton" .. stanceIndex]
        or (StanceBar and StanceBar.actionButtons and StanceBar.actionButtons[stanceIndex])
        or nil
end

local function GetPetButton(petIndex)
    return _G["PetActionButton" .. petIndex]
        or (PetActionBar and PetActionBar.actionButtons and PetActionBar.actionButtons[petIndex])
        or nil
end

-- ============================================================================
-- 3. PURE LUA CACHES FOR SECRET-FREE COMBAT TELEMETRY & COOLDOWNS
-- ============================================================================

local PET_TOKEN_FILE_DATA_IDS = {
    ["PET_ACTION_ATTACK"] = 132152,
    ["PET_ACTION_ATTACK_TEXTURE"] = 132152,
    ["PET_ACTION_FOLLOW"] = 132328,
    ["PET_ACTION_FOLLOW_TEXTURE"] = 132328,
    ["PET_ACTION_WAIT"] = 136106,
    ["PET_ACTION_WAIT_TEXTURE"] = 136106,
    ["PET_ACTION_STAY"] = 136106,
    ["PET_ACTION_STAY_TEXTURE"] = 136106,
    ["PET_ACTION_MOVE_TO"] = 457329,
    ["PET_ACTION_MOVE_TO_TEXTURE"] = 457329,
    ["PET_ACTION_MOVETO"] = 457329,
    ["PET_MODE_AGGRESSIVE"] = 132270,
    ["PET_MODE_AGGRESSIVE_TEXTURE"] = 132270,
    ["PET_MODE_DEFENSIVE"] = 132110,
    ["PET_MODE_DEFENSIVE_TEXTURE"] = 132110,
    ["PET_MODE_DEFENSIVEASSIST"] = 132110,
    ["PET_MODE_DEFENSIVEASSIST_TEXTURE"] = 132110,
    ["PET_MODE_PASSIVE"] = 132311,
    ["PET_MODE_PASSIVE_TEXTURE"] = 132311,
    ["PET_MODE_ASSIST"] = 524348,
    ["PET_MODE_ASSIST_TEXTURE"] = 524348,

    ["INTERFACE\\ICONS\\ABILITY_GHOULFRENZY"] = 132152,
    ["INTERFACE\\ICONS\\ABILITY_TRACKING"] = 132328,
    ["INTERFACE\\ICONS\\SPELL_NATURE_TIMESTOP"] = 136106,
    ["INTERFACE\\ICONS\\ABILITY_HUNTER_PET_GOTO"] = 457329,
    ["INTERFACE\\ICONS\\ABILITY_RACIAL_BLOODRAGE"] = 132270,
    ["INTERFACE\\ICONS\\ABILITY_PHYSICAL_TAUNT"] = 132270,
    ["INTERFACE\\ICONS\\ABILITY_DEFEND"] = 132110,
    ["INTERFACE\\ICONS\\SPELL_MAGIC_POLYMORPHCHICKEN"] = 132311,
    ["INTERFACE\\ICONS\\ABILITY_SEAL"] = 132311,
    ["INTERFACE\\ICONS\\ABILITY_HUNTER_PET_ASSIST"] = 524348,
}

local resolvedTextureCache = {}

-- Per-StreamDeck-Slot (1..116) state tables
local slotHasAction = {}
local slotFileDataID = {}
local slotSpellID = {}
local slotStacks = {}
local activeCooldownEnd = {}
local activeCooldownDuration = {}

-- Per-WoW-ActionSlot (1..180) state tables (supports stance/stealth paging on Bar 1 in combat)
local wowSlotHasAction = {}
local wowSlotFileDataID = {}
local wowSlotSpellID = {}
local wowSlotStacks = {}
local wowSlotCooldownEnd = {}
local wowSlotCooldownDuration = {}

-- SpellID -> Base Cooldown in seconds
local spellBaseCooldown = {}

for s = 1, MAX_SLOTS do
    slotHasAction[s] = false
    slotFileDataID[s] = 0
    slotSpellID[s] = 0
    slotStacks[s] = 0
    activeCooldownEnd[s] = 0
    activeCooldownDuration[s] = 0
end

for w = 1, 180 do
    wowSlotHasAction[w] = false
    wowSlotFileDataID[w] = 0
    wowSlotSpellID[w] = 0
    wowSlotStacks[w] = 0
    wowSlotCooldownEnd[w] = 0
    wowSlotCooldownDuration[w] = 0
end

-- ============================================================================
-- 4. TELEMETRY FRAME & OUT-OF-COMBAT ICON / SPELL / COOLDOWN SCANNER
-- ============================================================================

local telemetryFrame = CreateFrame("Frame", "WoWDeckTelemetryFrame", UIParent)
telemetryFrame:SetFrameStrata("TOOLTIP")
telemetryFrame:SetFrameLevel(9999)
telemetryFrame:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 0, 0)

local helperTex = telemetryFrame:CreateTexture(nil, "BACKGROUND")
helperTex:SetSize(1, 1)
helperTex:SetAlpha(0)

-- Strictly out-of-combat icon resolver
local function ResolveTextureToFileDataID(texOrToken, tokenName, spellID, blizzButton)
    if InCombatLockdown() then
        return 0
    end

    local numDirect = SafeNumber(texOrToken)
    if numDirect > 0 then
        return numDirect
    end

    if type(texOrToken) == "string" and resolvedTextureCache[texOrToken] then
        return resolvedTextureCache[texOrToken]
    end

    if type(tokenName) == "string" and tokenName ~= "" then
        local byName = PET_TOKEN_FILE_DATA_IDS[tokenName] or PET_TOKEN_FILE_DATA_IDS[string.upper(tokenName)]
        if byName then
            return byName
        end
    end

    local originalKey = type(texOrToken) == "string" and texOrToken or nil

    if type(texOrToken) == "string" and texOrToken ~= "" then
        local direct = PET_TOKEN_FILE_DATA_IDS[texOrToken]
            or PET_TOKEN_FILE_DATA_IDS[string.upper(string.gsub(texOrToken, "/", "\\"))]
        if direct then
            resolvedTextureCache[originalKey] = direct
            return direct
        end

        local globalVal = _G[texOrToken]
        local globalNum = SafeNumber(globalVal)
        if globalNum > 0 then
            resolvedTextureCache[originalKey] = globalNum
            return globalNum
        elseif type(globalVal) == "string" and globalVal ~= "" then
            local fromGlobal = PET_TOKEN_FILE_DATA_IDS[globalVal]
                or PET_TOKEN_FILE_DATA_IDS[string.upper(string.gsub(globalVal, "/", "\\"))]
            if fromGlobal then
                resolvedTextureCache[originalKey] = fromGlobal
                return fromGlobal
            end
            texOrToken = globalVal
        end
    end

    local safeSpellID = SafeNumber(spellID)
    if safeSpellID > 0 then
        if GetSpellTexture then
            local st = SafeNumber(GetSpellTexture(safeSpellID))
            if st > 0 then
                if originalKey then resolvedTextureCache[originalKey] = st end
                return st
            end
        end
        if C_Spell and C_Spell.GetSpellTexture then
            local st = SafeNumber(C_Spell.GetSpellTexture(safeSpellID))
            if st > 0 then
                if originalKey then resolvedTextureCache[originalKey] = st end
                return st
            end
        end
    end

    if blizzButton then
        local btnIcon = blizzButton.icon or (blizzButton.GetName and _G[blizzButton:GetName() .. "Icon"])
        if btnIcon then
            if btnIcon.GetTextureFileID then
                local fid = SafeNumber(btnIcon:GetTextureFileID())
                if fid > 0 then
                    if originalKey then resolvedTextureCache[originalKey] = fid end
                    return fid
                end
            end
            if btnIcon.GetTexture then
                local raw = SafeNumber(btnIcon:GetTexture())
                if raw > 0 then
                    if originalKey then resolvedTextureCache[originalKey] = raw end
                    return raw
                end
            end
        end
    end

    if type(texOrToken) == "string" and texOrToken ~= "" then
        helperTex:SetTexture(texOrToken)
        if helperTex.GetTextureFileID then
            local fid = SafeNumber(helperTex:GetTextureFileID())
            if fid > 0 then
                if originalKey then resolvedTextureCache[originalKey] = fid end
                return fid
            end
        end
        local numTex = SafeNumber(helperTex:GetTexture())
        if numTex > 0 then
            if originalKey then resolvedTextureCache[originalKey] = numTex end
            return numTex
        end
    end

    return 0
end

local function CacheBaseCooldownForSpell(spellID)
    local sID = SafeNumber(spellID)
    if sID <= 0 or InCombatLockdown() then
        return
    end
    if GetSpellBaseCooldown then
        local ok, baseMs = pcall(GetSpellBaseCooldown, sID)
        if ok then
            local sec = SafeNumber(baseMs) / 1000
            if sec > GCD_THRESHOLD then
                spellBaseCooldown[sID] = sec
                return
            end
        end
    end
    if C_Spell and C_Spell.GetSpellBaseCooldown then
        local ok, baseMs = pcall(C_Spell.GetSpellBaseCooldown, sID)
        if ok then
            local sec = SafeNumber(baseMs) / 1000
            if sec > GCD_THRESHOLD then
                spellBaseCooldown[sID] = sec
                return
            end
        end
    end
end

local function ResolveActionSlotSpellIDOutOfCombat(wowSlot)
    if InCombatLockdown() then
        return 0
    end
    local getInfoFn = GetActionInfo or (C_ActionBar and C_ActionBar.GetActionInfo)
    if getInfoFn then
        local ok, actionType, id = pcall(getInfoFn, wowSlot)
        if ok and actionType then
            if actionType == "spell" then
                local spellId = SafeNumber(id)
                if spellId > 0 then
                    return spellId
                end
            elseif actionType == "macro" and GetMacroSpell then
                local okM, macroSpellId = pcall(GetMacroSpell, id)
                if okM then
                    local spellId = SafeNumber(macroSpellId)
                    if spellId > 0 then
                        return spellId
                    end
                end
            end
        end
    end
    if C_ActionBar and C_ActionBar.GetActionSpellID then
        local okS, sID = pcall(C_ActionBar.GetActionSpellID, wowSlot)
        if okS then
            return SafeNumber(sID)
        end
    end
    return 0
end

local function ReadCooldownOutOfCombat(wowSlot)
    if InCombatLockdown() then
        return 0, 0, 1
    end
    if GetActionCooldown then
        local ok, s, d, e = pcall(GetActionCooldown, wowSlot)
        if ok then
            if type(s) == "table" then
                return SafeNumber(s.startTime), SafeNumber(s.duration), SafeBoolean(s.isEnabled, true) and 1 or 0
            end
            return SafeNumber(s), SafeNumber(d), SafeBoolean(e, true) and 1 or 0
        end
    end
    if C_ActionBar and C_ActionBar.GetActionCooldown then
        local ok, cdInfo, d, e = pcall(C_ActionBar.GetActionCooldown, wowSlot)
        if ok then
            if type(cdInfo) == "table" then
                return SafeNumber(cdInfo.startTime), SafeNumber(cdInfo.duration), SafeBoolean(cdInfo.isEnabled, true) and 1 or 0
            end
            return SafeNumber(cdInfo), SafeNumber(d), SafeBoolean(e, true) and 1 or 0
        end
    end
    return 0, 0, 1
end

local function ReadUsableAndRange(wowSlot)
    local isUsable = true
    local notEnoughMana = false
    if IsUsableAction then
        local ok, u, m = pcall(IsUsableAction, wowSlot)
        if ok then
            if type(u) == "table" then
                isUsable = SafeBoolean(u.isUsable, true)
                notEnoughMana = SafeBoolean(u.notEnoughMana, false)
            else
                isUsable = SafeBoolean(u, true)
                notEnoughMana = SafeBoolean(m, false)
            end
        end
    elseif C_ActionBar and C_ActionBar.IsUsableAction then
        local ok, u, m = pcall(C_ActionBar.IsUsableAction, wowSlot)
        if ok then
            if type(u) == "table" then
                isUsable = SafeBoolean(u.isUsable, true)
                notEnoughMana = SafeBoolean(u.notEnoughMana, false)
            else
                isUsable = SafeBoolean(u, true)
                notEnoughMana = SafeBoolean(m, false)
            end
        end
    end

    local outOfRange = false
    if IsActionInRange then
        local ok, r = pcall(IsActionInRange, wowSlot)
        if ok and r ~= nil and not (issecretvalue and issecretvalue(r)) then
            outOfRange = (r == false or r == 0)
        end
    elseif C_ActionBar and C_ActionBar.IsActionInRange then
        local ok, r = pcall(C_ActionBar.IsActionInRange, wowSlot)
        if ok and r ~= nil and not (issecretvalue and issecretvalue(r)) then
            outOfRange = (r == false or r == 0)
        end
    end

    return isUsable, notEnoughMana, outOfRange
end

local function ScanSingleWoWActionSlotOutOfCombat(wowSlot, blizzBtnName)
    if InCombatLockdown() then
        return
    end

    local tex = nil
    if GetActionTexture then
        local ok, t = pcall(GetActionTexture, wowSlot)
        if ok then tex = t end
    elseif C_ActionBar and C_ActionBar.GetActionTexture then
        local ok, t = pcall(C_ActionBar.GetActionTexture, wowSlot)
        if ok then tex = t end
    end

    local hasAct = (tex ~= nil)
    local hasActionFn = HasAction or (C_ActionBar and C_ActionBar.HasAction)
    if not hasAct and hasActionFn then
        local ok, h = pcall(hasActionFn, wowSlot)
        if ok then hasAct = SafeBoolean(h, false) end
    end

    wowSlotHasAction[wowSlot] = hasAct
    if not hasAct then
        wowSlotFileDataID[wowSlot] = 0
        wowSlotSpellID[wowSlot] = 0
        wowSlotStacks[wowSlot] = 0
        wowSlotCooldownEnd[wowSlot] = 0
        wowSlotCooldownDuration[wowSlot] = 0
        return
    end

    local spellID = ResolveActionSlotSpellIDOutOfCombat(wowSlot)
    wowSlotSpellID[wowSlot] = spellID
    if spellID > 0 then
        CacheBaseCooldownForSpell(spellID)
    end

    local blizzBtn = blizzBtnName and _G[blizzBtnName] or nil
    local fid = ResolveTextureToFileDataID(tex, nil, spellID, blizzBtn)
    if fid > 0 then
        wowSlotFileDataID[wowSlot] = fid
    end

    local stacks = 0
    local getCountFn = GetActionCount or (C_ActionBar and C_ActionBar.GetActionCount)
    if getCountFn then
        local ok, c = pcall(getCountFn, wowSlot)
        if ok then stacks = SafeNumber(c) end
    end
    if stacks <= 0 then
        local getChargesFn = GetActionCharges or (C_ActionBar and C_ActionBar.GetActionCharges)
        if getChargesFn then
            local okCh, ch1, ch2 = pcall(getChargesFn, wowSlot)
            if okCh then
                if type(ch1) == "table" then
                    local cur = SafeNumber(ch1.currentCharges)
                    local maxCh = SafeNumber(ch1.maxCharges)
                    if maxCh > 1 then
                        stacks = cur
                    end
                else
                    local cur = SafeNumber(ch1)
                    local maxCh = SafeNumber(ch2)
                    if maxCh > 1 then
                        stacks = cur
                    end
                end
            end
        end
    end
    wowSlotStacks[wowSlot] = stacks

    local start, duration, enable = ReadCooldownOutOfCombat(wowSlot)
    if start > 0 and duration > GCD_THRESHOLD and enable ~= 0 then
        wowSlotCooldownEnd[wowSlot] = start + duration
        wowSlotCooldownDuration[wowSlot] = duration
        if spellID > 0 then
            spellBaseCooldown[spellID] = duration
        end
    elseif start == 0 or duration <= GCD_THRESHOLD then
        wowSlotCooldownEnd[wowSlot] = 0
        wowSlotCooldownDuration[wowSlot] = 0
    end
end

local function ScanAllBonusBarSlotsOutOfCombat()
    if InCombatLockdown() then
        return
    end
    -- Scan bonus bar / paging action slots 73..120 out of combat so stance swaps in combat have icons & spellIDs ready
    for wowSlot = 73, 120 do
        ScanSingleWoWActionSlotOutOfCombat(wowSlot, nil)
    end
end

local function EncodeCooldownByte(seconds)
    local sec = SafeNumber(seconds)
    if sec <= 0 then
        return 0
    end
    local rounded = ceil(sec)
    if rounded <= 120 then
        return rounded
    end
    return min(255, 120 + ceil((rounded - 120) / 60))
end

local function ComputeSmoothCooldownMetrics(rem, totalDuration)
    if rem <= 0 then
        return 0, 0.0, false
    end
    local cdSeconds = EncodeCooldownByte(rem)
    local actualSeconds = ceil(rem)
    local denom = (totalDuration and totalDuration > 0) and totalDuration or max(1.0, actualSeconds)
    local progress = min(1.0, max(0.0, rem / denom))
    return cdSeconds, progress, true
end

local function QuerySlotTelemetry(sdIndex, now)
    local inCombat = InCombatLockdown()

    -- 1. Action Bars 1..8 (sdIndex 1..96)
    if sdIndex >= 1 and sdIndex <= 96 then
        local wowSlot = GetEffectiveWoWSlot(sdIndex)
        if not wowSlot then
            return false, 0, 0, false, false, false, false, 0, 0.0, 0
        end

        if not inCombat then
            ScanSingleWoWActionSlotOutOfCombat(wowSlot, SD_INDEX_TO_BLIZZ_BTN_NAME[sdIndex])
            slotHasAction[sdIndex] = wowSlotHasAction[wowSlot]
            slotFileDataID[sdIndex] = wowSlotFileDataID[wowSlot]
            slotSpellID[sdIndex] = wowSlotSpellID[wowSlot]
            slotStacks[sdIndex] = wowSlotStacks[wowSlot]
            activeCooldownEnd[sdIndex] = wowSlotCooldownEnd[wowSlot]
            activeCooldownDuration[sdIndex] = wowSlotCooldownDuration[wowSlot]
        end

        local hasAction = wowSlotHasAction[wowSlot]
        if hasAction == nil then
            hasAction = slotHasAction[sdIndex]
        end
        if not hasAction then
            return false, 0, 0, false, false, false, false, 0, 0.0, 0
        end

        local fileDataID = wowSlotFileDataID[wowSlot]
        if not fileDataID or fileDataID <= 0 then
            fileDataID = slotFileDataID[sdIndex] or 0
        end

        local endTime = max(activeCooldownEnd[sdIndex] or 0, wowSlotCooldownEnd[wowSlot] or 0)
        local totalDuration = max(activeCooldownDuration[sdIndex] or 0, wowSlotCooldownDuration[wowSlot] or 0)
        if totalDuration <= 0 then
            local spID = wowSlotSpellID[wowSlot] or slotSpellID[sdIndex] or 0
            if spID > 0 then
                totalDuration = spellBaseCooldown[spID] or 0
            end
        end

        local rem = endTime - now
        local cdSeconds, cdProgress, onCooldown = ComputeSmoothCooldownMetrics(rem, totalDuration)

        local isUsable, notEnoughMana, outOfRange = ReadUsableAndRange(wowSlot)
        local stacks = wowSlotStacks[wowSlot] or slotStacks[sdIndex] or 0

        return true, fileDataID, cdSeconds, onCooldown, isUsable, notEnoughMana, outOfRange, stacks, cdProgress, totalDuration

    -- 2. Stance Bar (sdIndex 97..106 -> Stance 1..10)
    elseif sdIndex >= 97 and sdIndex <= 106 then
        local stanceIndex = sdIndex - 96
        if not GetShapeshiftFormInfo then
            return false, 0, 0, false, false, false, false, 0, 0.0, 0
        end
        local numForms = GetNumShapeshiftForms and SafeNumber(GetNumShapeshiftForms()) or 0
        if stanceIndex < 1 or stanceIndex > numForms then
            slotHasAction[sdIndex] = false
            return false, 0, 0, false, false, false, false, 0, 0.0, 0
        end

        local icon, active, castable, spellID = GetShapeshiftFormInfo(stanceIndex)
        if not icon then
            slotHasAction[sdIndex] = false
            return false, 0, 0, false, false, false, false, 0, 0.0, 0
        end

        slotHasAction[sdIndex] = true
        local safeSpell = SafeNumber(spellID)

        if not inCombat then
            if safeSpell > 0 then
                slotSpellID[sdIndex] = safeSpell
                CacheBaseCooldownForSpell(safeSpell)
            end
            local stanceBtn = GetStanceButton(stanceIndex)
            local fid = ResolveTextureToFileDataID(icon, nil, safeSpell, stanceBtn)
            if fid > 0 then
                slotFileDataID[sdIndex] = fid
            end
            if GetShapeshiftFormCooldown then
                local ok, s, d, e = pcall(GetShapeshiftFormCooldown, stanceIndex)
                if ok then
                    local start = SafeNumber(s)
                    local duration = SafeNumber(d)
                    local enable = SafeBoolean(e, true)
                    if start > 0 and duration > GCD_THRESHOLD and enable then
                        activeCooldownEnd[sdIndex] = start + duration
                        activeCooldownDuration[sdIndex] = duration
                        if safeSpell > 0 then
                            spellBaseCooldown[safeSpell] = duration
                        end
                    elseif start == 0 or duration <= GCD_THRESHOLD then
                        activeCooldownEnd[sdIndex] = 0
                        activeCooldownDuration[sdIndex] = 0
                    end
                end
            end
        end

        local endTime = activeCooldownEnd[sdIndex] or 0
        local totalDuration = activeCooldownDuration[sdIndex] or (safeSpell > 0 and spellBaseCooldown[safeSpell]) or 0
        local rem = endTime - now
        local cdSeconds, cdProgress, onCooldown = ComputeSmoothCooldownMetrics(rem, totalDuration)

        local isCastable = SafeBoolean(castable, true)
        local isActive = SafeBoolean(active, false)
        return true, slotFileDataID[sdIndex] or 0, cdSeconds, onCooldown, isCastable, not isCastable, false, isActive and 1 or 0, cdProgress, totalDuration

    -- 3. Pet Bar (sdIndex 107..116 -> Pet 1..10)
    elseif sdIndex >= 107 and sdIndex <= 116 then
        local petIndex = sdIndex - 106
        if not GetPetActionInfo then
            return false, 0, 0, false, false, false, false, 0, 0.0, 0
        end
        local name, texture, isToken, isActive, _, _, spellID = GetPetActionInfo(petIndex)
        if not name and not texture then
            slotHasAction[sdIndex] = false
            return false, 0, 0, false, false, false, false, 0, 0.0, 0
        end

        slotHasAction[sdIndex] = true
        local safeSpell = SafeNumber(spellID)

        if not inCombat then
            if safeSpell > 0 then
                slotSpellID[sdIndex] = safeSpell
                CacheBaseCooldownForSpell(safeSpell)
            end
            local petBtn = GetPetButton(petIndex)
            local resolvedTex = (SafeBoolean(isToken, false) and type(texture) == "string" and _G[texture]) or texture
            local fid = ResolveTextureToFileDataID(resolvedTex, name, safeSpell, petBtn)
            if fid == 0 and texture ~= resolvedTex then
                fid = ResolveTextureToFileDataID(texture, name, safeSpell, petBtn)
            end
            if fid > 0 then
                slotFileDataID[sdIndex] = fid
            end
            if GetPetActionCooldown then
                local ok, s, d, e = pcall(GetPetActionCooldown, petIndex)
                if ok then
                    local start = SafeNumber(s)
                    local duration = SafeNumber(d)
                    local enable = SafeBoolean(e, true)
                    if start > 0 and duration > GCD_THRESHOLD and enable then
                        activeCooldownEnd[sdIndex] = start + duration
                        activeCooldownDuration[sdIndex] = duration
                        if safeSpell > 0 then
                            spellBaseCooldown[safeSpell] = duration
                        end
                    elseif start == 0 or duration <= GCD_THRESHOLD then
                        activeCooldownEnd[sdIndex] = 0
                        activeCooldownDuration[sdIndex] = 0
                    end
                end
            end
        end

        local endTime = activeCooldownEnd[sdIndex] or 0
        local totalDuration = activeCooldownDuration[sdIndex] or (safeSpell > 0 and spellBaseCooldown[safeSpell]) or 0
        local rem = endTime - now
        local cdSeconds, cdProgress, onCooldown = ComputeSmoothCooldownMetrics(rem, totalDuration)

        local petUsable = true
        if GetPetActionsUsable then
            local ok, u = pcall(GetPetActionsUsable)
            if ok then
                petUsable = SafeBoolean(u, true)
            end
        end
        local activeFlag = SafeBoolean(isActive, false)
        return true, slotFileDataID[sdIndex] or 0, cdSeconds, onCooldown, petUsable, false, false, activeFlag and 1 or 0, cdProgress, totalDuration
    end

    return false, 0, 0, false, false, false, false, 0, 0.0, 0
end

-- ============================================================================
-- 5. CANDIDATE_KEY_POOL (255 VERIFIED CANDIDATES, INDEX 1..255)
-- ============================================================================

local BASE_KEYS_41 = {
    "1",
    "2",
    "3",
    "4",
    "5",
    "6",
    "7",
    "8",
    "9",
    "NUMPADMULTIPLY",
    "NUMPADPLUS",
    "NUMPADMINUS",
    "NUMPADDIVIDE",
    "INSERT",
    "DELETE",
    "HOME",
    "END",
    "PAGEUP",
    "PAGEDOWN",
    "BACKSPACE",
    "UP",
    "DOWN",
    "LEFT",
    "RIGHT",
    "B",
    "C",
    "F",
    "G",
    "H",
    "I",
    "J",
    "K",
    "L",
    "M",
    "N",
    "O",
    "P",
    "T",
    "U",
    "V",
    "X",
}

local MOD_PREFIXES_4 = {
    "CTRL-SHIFT-", -- Pool 1..41
    "ALT-SHIFT-",  -- Pool 42..82
    "CTRL-",       -- Pool 83..123
    "ALT-",        -- Pool 124..164
}

local F_KEYS_12 = {
    "F1", "F2", "F3", "F4", "F5", "F6",
    "F7", "F8", "F9", "F10", "F11", "F12",
}

local CANDIDATE_KEY_POOL = {}

for modIdx = 1, 4 do
    local prefix = MOD_PREFIXES_4[modIdx]
    for keyIdx = 1, 41 do
        CANDIDATE_KEY_POOL[#CANDIDATE_KEY_POOL + 1] = prefix .. BASE_KEYS_41[keyIdx]
    end
end

-- 165..174: CTRL-NUMPAD0 .. CTRL-NUMPAD9
for numDigit = 0, 9 do
    CANDIDATE_KEY_POOL[#CANDIDATE_KEY_POOL + 1] = "CTRL-NUMPAD" .. numDigit
end

-- 175..186: Unmodified F1..F12 (WoW Forever ignores F13..F24)
for fIdx = 1, 12 do
    CANDIDATE_KEY_POOL[#CANDIDATE_KEY_POOL + 1] = F_KEYS_12[fIdx]
end

-- 187..197: SHIFT-F1..F12 excluding SHIFT-F10
for fIdx = 1, 12 do
    if fIdx ~= 10 then
        CANDIDATE_KEY_POOL[#CANDIDATE_KEY_POOL + 1] = "SHIFT-" .. F_KEYS_12[fIdx]
    end
end

-- 198..208: CTRL-F1..F12 excluding CTRL-F4
for fIdx = 1, 12 do
    if fIdx ~= 4 then
        CANDIDATE_KEY_POOL[#CANDIDATE_KEY_POOL + 1] = "CTRL-" .. F_KEYS_12[fIdx]
    end
end

-- 209..220: CTRL-SHIFT-F1..F12
for fIdx = 1, 12 do
    CANDIDATE_KEY_POOL[#CANDIDATE_KEY_POOL + 1] = "CTRL-SHIFT-" .. F_KEYS_12[fIdx]
end

-- 221..232: ALT-SHIFT-F1..F12
for fIdx = 1, 12 do
    CANDIDATE_KEY_POOL[#CANDIDATE_KEY_POOL + 1] = "ALT-SHIFT-" .. F_KEYS_12[fIdx]
end

-- 233..244: ALT-CTRL-SHIFT-F1..F12 (Blizzard modifier order ALT-CTRL-SHIFT; never pure CTRL-ALT)
for fIdx = 1, 12 do
    CANDIDATE_KEY_POOL[#CANDIDATE_KEY_POOL + 1] = "ALT-CTRL-SHIFT-" .. F_KEYS_12[fIdx]
end

-- 245..255: ALT-CTRL-SHIFT- + first 11 layout-independent keys (1..9, NUMPADMULTIPLY, NUMPADPLUS)
for keyIdx = 1, 11 do
    CANDIDATE_KEY_POOL[#CANDIDATE_KEY_POOL + 1] = "ALT-CTRL-SHIFT-" .. BASE_KEYS_41[keyIdx]
end

local TOTAL_CANDIDATES = #CANDIDATE_KEY_POOL -- 255

local PROTECTED_KEYS = {
    ["Q"] = true,
    ["E"] = true,
    ["R"] = true,
    ["W"] = true,
    ["A"] = true,
    ["S"] = true,
    ["D"] = true,
}

local slotToPoolIndex = {}
for s = 1, MAX_SLOTS do
    slotToPoolIndex[s] = s
end

-- ============================================================================
-- 6. TELEMETRY PIXEL STRIP LAYOUT & 20 Hz SECRET-FREE ENCODER
-- ============================================================================

local pixels = {}
local progressPixels = {}
local lastAppliedPhysHeight = 0
local lastAppliedPhysWidth = 0
local lastAppliedUiHeight = 0
local freePoolKeyCount = 0
local rotationBindings = {}
local rotationCursor = 0
local rotationHoldCounter = 0
local usedPoolKeyCount = 0
local staticActionsBoundCount = 0
local macroBindings = {}
local macroBindingsBoundCount = 0
local macroRotationStep = 0
local macroHoldCounter = 0
local macroRevision = 0
local cvarDiagnosticsChecked = false

-- ============================================================================
-- 5b. LOCALIZATION (GetLocale: deDE, frFR, enUS Fallback) & CVAR DIAGNOSTICS
-- ============================================================================

local LOCALE_STRINGS = {
    enUS = {
        CVAR_POPUP_TEXT =
            "WoWDeckBridge detected non-default graphics values:\n\n" ..
            "Contrast: %.2f (expected 50)\nBrightness: %.2f (expected 50)\nGamma: %.2f (expected 1.0)\n\n" ..
            "IMPORTANT: WoWDeck ONLY works with the default values (contrast 50, brightness 50, gamma 1.0). " ..
            "With modified values, all Stream Deck keys remain blank/empty (and no update warning appears).\n\n" ..
            "Values like this are often saved permanently in Config.wtf by addons such as Panorama Forever even after disabling them.\n\n" ..
            "Run these commands in chat to reset:\n" ..
            "/console contrast 50\n/console brightness 50\n/console gamma 1",
        CVAR_CHAT_WARN =
            "|cffffb100[WoWDeckBridge]|r Graphics CVars deviate (c=%.2f b=%.2f g=%.2f). Reset via: /console contrast 50 | /console brightness 50 | /console gamma 1",
        OPT_SUBTITLE = "Zero-Config optical telemetry bridge & dynamic 255-key pool status.",
        OPT_POOL_HEADER = "255-Key Pool Status",
        OPT_POOL_FMT = "Used: %d / 255  |  Free: %d  (116 Action Slots + %d Static Actions + %d Macros)",
        OPT_CVAR_HEADER = "Graphics CVar Diagnostics",
        OPT_CVAR_OK = "OK — contrast=50.00, brightness=50.00, gamma=1.00 (1:1 telemetry clean)",
        OPT_CVAR_WARN_FMT = "DEVIATION — contrast=%.2f, brightness=%.2f, gamma=%.2f (expected 50 / 50 / 1.0). Reset: /console contrast 50 | /console brightness 50 | /console gamma 1",
        OPT_KEYDOWN_HEADER = "Click Timing (ActionButtonUseKeyDown)",
        OPT_KEYDOWN_DOWN = "Active: Trigger on KeyDown (matched to Stream Deck SendInput Down + 30ms + Up)",
        OPT_KEYDOWN_UP = "Active: Trigger on KeyUp (matched to Stream Deck SendInput Down + 30ms + Up)",
        OPT_RESYNC_BTN = "Resync Keybinds",
        OPT_RESYNC_OK = "Keybinds resynced (%d free / 255 pool keys remaining).",
        OPT_RESYNC_COMBAT = "In combat lockdown — keybind resync queued for combat end.",
        OPT_HINT = "Tip: Graphics addons such as Panorama Forever can persist contrast/brightness/gamma changes in Config.wtf even after deactivation. Static utility buttons (Hearthstone, Markers, Pings, Group Tools, Interact, Emotes) are auto-bound out of combat without slash commands.",
    },
    deDE = {
        CVAR_POPUP_TEXT =
            "WoWDeckBridge hat abweichende Grafik-Werte erkannt:\n\n" ..
            "Kontrast: %.2f (erwartet 50)\nHelligkeit: %.2f (erwartet 50)\nGamma: %.2f (erwartet 1.0)\n\n" ..
            "WICHTIG: WoWDeck funktioniert ausschließlich mit den Standardwerten (contrast 50, brightness 50, gamma 1.0). " ..
            "Bei abweichenden Werten bleiben alle Stream-Deck-Tasten leer (und es erscheint keine Update-Warnung).\n\n" ..
            "Solche Werte werden oft dauerhaft durch Addons wie Panorama Forever in Config.wtf gespeichert (auch nach dem Deaktivieren).\n\n" ..
            "Zum Zurücksetzen im Chat eingeben:\n" ..
            "/console contrast 50\n/console brightness 50\n/console gamma 1",
        CVAR_CHAT_WARN =
            "|cffffb100[WoWDeckBridge]|r Grafik-CVars weichen ab (c=%.2f b=%.2f g=%.2f). Reset: /console contrast 50 | /console brightness 50 | /console gamma 1",
        OPT_SUBTITLE = "Zero-Config Telemetrie-Brücke & Status des dynamischen 255-Tasten-Pools.",
        OPT_POOL_HEADER = "255-Tasten-Pool-Status",
        OPT_POOL_FMT = "Belegt: %d / 255  |  Frei: %d  (116 Action-Slots + %d statische Aktionen + %d Makros)",
        OPT_CVAR_HEADER = "Grafik-CVar-Diagnose",
        OPT_CVAR_OK = "OK — contrast=50.00, brightness=50.00, gamma=1.00 (1:1-Telemetrie sauber)",
        OPT_CVAR_WARN_FMT = "ABWEICHUNG — contrast=%.2f, brightness=%.2f, gamma=%.2f (erwartet 50 / 50 / 1.0). Reset: /console contrast 50 | /console brightness 50 | /console gamma 1",
        OPT_KEYDOWN_HEADER = "Klick-Verhalten (ActionButtonUseKeyDown)",
        OPT_KEYDOWN_DOWN = "Aktiv: Auslösung bei KeyDown (abgeglichen auf Stream Deck SendInput Down + 30ms + Up)",
        OPT_KEYDOWN_UP = "Aktiv: Auslösung bei KeyUp (abgeglichen auf Stream Deck SendInput Down + 30ms + Up)",
        OPT_RESYNC_BTN = "Keybinds neu synchronisieren",
        OPT_RESYNC_OK = "Keybinds synchronisiert (%d / 255 Pool-Tasten frei).",
        OPT_RESYNC_COMBAT = "Im Kampf — Keybind-Resync wird nach Kampfende automatisch ausgeführt.",
        OPT_HINT = "Hinweis: Grafik-Addons wie Panorama Forever können contrast/brightness/gamma dauerhaft in Config.wtf speichern (auch nach Deaktivierung). Statische Utility-Buttons (Ruhestein, Marker, Pings, Gruppen-Tools, Interaktion, Emotes) werden außerhalb des Kampfes automatisch ohne Slash-Commands gebunden.",
    },
    frFR = {
        CVAR_POPUP_TEXT =
            "WoWDeckBridge a détecté des valeurs graphiques non standard :\n\n" ..
            "Contraste : %.2f (attendu 50)\nLuminosité : %.2f (attendu 50)\nGamma : %.2f (attendu 1.0)\n\n" ..
            "IMPORTANT : WoWDeck fonctionne uniquement avec les valeurs par défaut (contrast 50, brightness 50, gamma 1.0). " ..
            "Avec des valeurs modifiées, toutes les touches du Stream Deck restent vides (et aucun avertissement de mise à jour n'apparaît).\n\n" ..
            "Ces réglages sont souvent enregistrés durablement dans Config.wtf par des addons comme Panorama Forever (même après désactivation).\n\n" ..
            "Exécutez ces commandes dans le chat :\n" ..
            "/console contrast 50\n/console brightness 50\n/console gamma 1",
        CVAR_CHAT_WARN =
            "|cffffb100[WoWDeckBridge]|r CVar graphiques modifiées (c=%.2f b=%.2f g=%.2f). Réinitialiser : /console contrast 50 | /console brightness 50 | /console gamma 1",
        OPT_SUBTITLE = "Pont de télémétrie optique Zero-Config & état du pool dynamique de 255 touches.",
        OPT_POOL_HEADER = "État du pool de 255 touches",
        OPT_POOL_FMT = "Utilisées : %d / 255  |  Libres : %d  (116 emplacements + %d actions statiques + %d macros)",
        OPT_CVAR_HEADER = "Diagnostic des CVar graphiques",
        OPT_CVAR_OK = "OK — contrast=50.00, brightness=50.00, gamma=1.00 (télémétrie 1:1 intacte)",
        OPT_CVAR_WARN_FMT = "ÉCART — contrast=%.2f, brightness=%.2f, gamma=%.2f (attendu 50 / 50 / 1.0). Réinitialiser : /console contrast 50 | /console brightness 50 | /console gamma 1",
        OPT_KEYDOWN_HEADER = "Déclenchement des clics (ActionButtonUseKeyDown)",
        OPT_KEYDOWN_DOWN = "Actif : déclenchement sur KeyDown (calé sur SendInput Down + 30ms + Up)",
        OPT_KEYDOWN_UP = "Actif : déclenchement sur KeyUp (calé sur SendInput Down + 30ms + Up)",
        OPT_RESYNC_BTN = "Resynchroniser les raccourcis",
        OPT_RESYNC_OK = "Raccourcis resynchronisés (%d / 255 touches libres).",
        OPT_RESYNC_COMBAT = "En combat — resynchronisation planifiée dès la fin du combat.",
        OPT_HINT = "Astuce : Des addons comme Panorama Forever peuvent conserver contrast/brightness/gamma dans Config.wtf même après désactivation. Les boutons utilitaires statiques (Pierre de foyer, Marqueurs, Pings, Outils de groupe, Interaction, Emotes) sont liés automatiquement hors combat.",
    },
}

local ACTIVE_LOCALE = (GetLocale and GetLocale()) or "enUS"
local L = LOCALE_STRINGS[ACTIVE_LOCALE] or LOCALE_STRINGS.enUS

local function GetGraphicsCVarStatus()
    if not GetCVar then
        return true, 50, 50, 1.0
    end
    local okC, rawContrast = pcall(GetCVar, "contrast")
    local okB, rawBrightness = pcall(GetCVar, "brightness")
    local okG, rawGamma = pcall(GetCVar, "gamma")

    local contrast = okC and tonumber(rawContrast) or 50
    local brightness = okB and tonumber(rawBrightness) or 50
    local gamma = okG and tonumber(rawGamma) or 1.0

    local eps = 0.01
    local isOk = math.abs(contrast - 50) <= eps and math.abs(brightness - 50) <= eps and math.abs(gamma - 1.0) <= eps
    return isOk, contrast, brightness, gamma
end

if StaticPopupDialogs then
    StaticPopupDialogs["WOWDECK_CVAR_WARNING"] = {
        text = "%s",
        button1 = OKAY or "OK",
        timeout = 0,
        whileDead = true,
        hideOnEscape = true,
        preferredIndex = 3,
    }
end

local function CheckGraphicsCVarsOnce()
    if cvarDiagnosticsChecked then
        return
    end
    cvarDiagnosticsChecked = true

    local isOk, contrast, brightness, gamma = GetGraphicsCVarStatus()
    if not isOk then
        local chatMsg = string.format(L.CVAR_CHAT_WARN, contrast, brightness, gamma)
        print(chatMsg)

        if StaticPopup_Show and StaticPopupDialogs and StaticPopupDialogs["WOWDECK_CVAR_WARNING"] then
            local popupMsg = string.format(L.CVAR_POPUP_TEXT, contrast, brightness, gamma)
            if C_Timer and C_Timer.After then
                C_Timer.After(0.5, function()
                    StaticPopup_Show("WOWDECK_CVAR_WARNING", popupMsg)
                end)
            else
                StaticPopup_Show("WOWDECK_CVAR_WARNING", popupMsg)
            end
        end
    end
end

local function QueryHearthstoneTelemetry(now)
    local okCount, itemCount = pcall(function()
        if C_Item and C_Item.GetItemCount then
            return C_Item.GetItemCount(HEARTHSTONE_ITEM_ID)
        elseif GetItemCount then
            return GetItemCount(HEARTHSTONE_ITEM_ID)
        end
        return 0
    end)
    local count = okCount and SafeNumber(itemCount) or 0
    if count <= 0 then
        return false, false, false, 0, 0, 0, 0, 0
    end

    local okCd, s, d, e = pcall(function()
        if C_Container and C_Container.GetItemCooldown then
            return C_Container.GetItemCooldown(HEARTHSTONE_ITEM_ID)
        elseif C_Item and C_Item.GetItemCooldown then
            return C_Item.GetItemCooldown(HEARTHSTONE_ITEM_ID)
        elseif GetItemCooldown then
            return GetItemCooldown(HEARTHSTONE_ITEM_ID)
        end
        return 0, 0, 1
    end)
    local start = okCd and SafeNumber(s) or 0
    local duration = okCd and SafeNumber(d) or 0
    local enabled = okCd and SafeBoolean(e, true) or true

    if enabled and start > 0 and duration > GCD_THRESHOLD then
        local rem = (start + duration) - now
        if rem > 0 then
            local cdByte = EncodeCooldownByte(rem)
            local durByte = EncodeCooldownByte(duration)
            local progress = min(1.0, max(0.0, rem / duration))
            local prog16 = min(65535, max(0, floor(progress * 65535 + 0.5)))
            local pHigh = band(rshift(prog16, 8), 0xFF)
            local pLow = band(prog16, 0xFF)
            local prog8 = ClampByte(floor(progress * 255 + 0.5))
            return true, true, true, cdByte, durByte, pHigh, pLow, prog8
        end
    end

    return true, true, false, 0, 0, 0, 0, 0
end

-- The strip sits at the top left unless the player chose the bottom left.
local function GetStripPoint()
    if WoWDeckBridgeRetailDB and WoWDeckBridgeRetailDB.stripCorner == "bottom" then
        return "BOTTOMLEFT"
    end
    return "TOPLEFT"
end

local function ApplyOneToOnePhysicalPixelScale()
    local physWidth, physHeight = GetPhysicalScreenSize()
    physWidth = SafeNumber(physWidth)
    physHeight = SafeNumber(physHeight)
    if physHeight <= 0 then
        physHeight = 1080
    end

    local uiHeight = (UIParent and UIParent.GetHeight and SafeNumber(UIParent:GetHeight())) or 768
    if uiHeight <= 0 then
        uiHeight = 768
    end

    lastAppliedPhysWidth = physWidth
    lastAppliedPhysHeight = physHeight
    lastAppliedUiHeight = uiHeight

    local scale = uiHeight / physHeight
    if scale <= 0 then
        scale = 1
    end

    telemetryFrame:SetScale(scale)
    telemetryFrame:ClearAllPoints()
    local point = GetStripPoint()
    -- Windows 11 rounds the corners of a normal window, which would clip the
    -- strip, so the bottom one starts 24 pixels in. The reader searches for it.
    local inset = point == "BOTTOMLEFT" and 24 or 0
    telemetryFrame:SetPoint(point, UIParent, point, inset, 0)
end

local function LayoutTelemetryPixels()
    ApplyOneToOnePhysicalPixelScale()
    telemetryFrame:SetSize(TOTAL_PIXELS, 2)

    for pixelIndex = 0, TOTAL_PIXELS - 1 do
        local tex = pixels[pixelIndex]
        if not tex then
            tex = telemetryFrame:CreateTexture(nil, "OVERLAY")
            if tex.SetSnapToPixelGrid then
                tex:SetSnapToPixelGrid(false)
                tex:SetTexelSnappingBias(0)
            end
            tex:SetColorTexture(0, 0, 0, 1)
            pixels[pixelIndex] = tex
        end
        tex:ClearAllPoints()
        tex:SetSize(1, 1)
        tex:SetPoint("TOPLEFT", telemetryFrame, "TOPLEFT", pixelIndex, 0)

        local progTex = progressPixels[pixelIndex]
        if not progTex then
            progTex = telemetryFrame:CreateTexture(nil, "OVERLAY")
            if progTex.SetSnapToPixelGrid then
                progTex:SetSnapToPixelGrid(false)
                progTex:SetTexelSnappingBias(0)
            end
            progTex:SetColorTexture(0, 0, 0, 1)
            progressPixels[pixelIndex] = progTex
        end
        progTex:ClearAllPoints()
        progTex:SetSize(1, 1)
        progTex:SetPoint("TOPLEFT", telemetryFrame, "TOPLEFT", pixelIndex, -1)
    end

    pixels[0]:SetColorTexture(18 / 255, 52 / 255, 86 / 255, 1)
    pixels[1]:SetColorTexture(120 / 255, 154 / 255, 188 / 255, 1)
    pixels[TOTAL_PIXELS - 1]:SetColorTexture(86 / 255, 52 / 255, 18 / 255, 1)

    progressPixels[0]:SetColorTexture(18 / 255, 52 / 255, 86 / 255, 1)
    progressPixels[1]:SetColorTexture(188 / 255, 154 / 255, 120 / 255, 1)
    progressPixels[TOTAL_PIXELS - 1]:SetColorTexture(120 / 255, 188 / 255, 154 / 255, 1)
end

LayoutTelemetryPixels()

local function UpdateTelemetry(advanceRotation)
    local shouldAdvance = (advanceRotation ~= false)
    local curPhysW, curPhysH = GetPhysicalScreenSize()
    local curUiH = (UIParent and UIParent.GetHeight and SafeNumber(UIParent:GetHeight())) or 768
    if SafeNumber(curPhysH) ~= lastAppliedPhysHeight or SafeNumber(curPhysW) ~= lastAppliedPhysWidth or math.abs(curUiH - lastAppliedUiHeight) > 0.01 then
        LayoutTelemetryPixels()
    end

    local p0 = pixels[0]
    local p1 = pixels[1]
    local pEnd = pixels[TOTAL_PIXELS - 1]
    if p0 then p0:SetColorTexture(18 / 255, 52 / 255, 86 / 255, 1) end
    if p1 then p1:SetColorTexture(120 / 255, 154 / 255, 188 / 255, 1) end
    if pEnd then pEnd:SetColorTexture(86 / 255, 52 / 255, 18 / 255, 1) end

    local pp0 = progressPixels[0]
    local pp1 = progressPixels[1]
    local ppEnd = progressPixels[TOTAL_PIXELS - 1]
    if pp0 then pp0:SetColorTexture(18 / 255, 52 / 255, 86 / 255, 1) end
    if pp1 then pp1:SetColorTexture(188 / 255, 154 / 255, 120 / 255, 1) end
    if ppEnd then ppEnd:SetColorTexture(120 / 255, 188 / 255, 154 / 255, 1) end

    local now = SafeNumber(GetTime())
    local row0XorR, row0XorG, row0XorB = 0, 0, 0
    local row1XorR, row1XorG, row1XorB = 0, 0, 0

    for s = 1, MAX_SLOTS do
        local pixelAIndex = 2 + (s - 1) * 2
        local pixelBIndex = pixelAIndex + 1
        local texA = pixels[pixelAIndex]
        local texB = pixels[pixelBIndex]
        local progTexA = progressPixels[pixelAIndex]
        local progTexB = progressPixels[pixelBIndex]

        if texA and texB then
            local poolIdx = ClampByte(slotToPoolIndex[s] or s)

            local ok, hasAction, fileDataID, cdSeconds, onCooldown, isUsable, notEnoughMana, outOfRange, stacks, cdProgress, totalDuration =
                pcall(QuerySlotTelemetry, s, now)
            if not ok then
                hasAction = false
                cdProgress = 0.0
                totalDuration = 0
            end

            fileDataID = SafeNumber(fileDataID)
            cdSeconds = ClampByte(cdSeconds)
            stacks = SafeNumber(stacks)
            cdProgress = min(1.0, max(0.0, SafeNumber(cdProgress)))
            totalDuration = SafeNumber(totalDuration)

            local rA, gA, bA = 0, 0, 0
            if hasAction and fileDataID > 0 then
                rA = band(rshift(fileDataID, 16), 0xFF)
                gA = band(rshift(fileDataID, 8), 0xFF)
                bA = band(fileDataID, 0xFF)
            end
            texA:SetColorTexture(rA / 255, gA / 255, bA / 255, 1)
            row0XorR = bxor(row0XorR, rA)
            row0XorG = bxor(row0XorG, gA)
            row0XorB = bxor(row0XorB, bA)

            if hasAction then
                local mask = 1 -- Bit 0: hasAction
                if isUsable then
                    mask = bor(mask, 2) -- Bit 1: isUsable
                end
                if notEnoughMana then
                    mask = bor(mask, 4) -- Bit 2: notEnoughMana
                end
                if outOfRange then
                    mask = bor(mask, 8) -- Bit 3: outOfRange
                end
                if onCooldown then
                    mask = bor(mask, 16) -- Bit 4: onCooldown / active
                end

                -- Row 0 keeps 3-bit fallback (0..7); Row 1 Pixel B Green encodes full 8-bit stacks (0..255).
                local clampedStacks = min(7, max(0, floor(stacks)))
                local greenByte = bor(mask, lshift(clampedStacks, 5))

                texB:SetColorTexture(cdSeconds / 255, greenByte / 255, poolIdx / 255, 1)
                row0XorR = bxor(row0XorR, cdSeconds)
                row0XorG = bxor(row0XorG, greenByte)
                row0XorB = bxor(row0XorB, poolIdx)

                if progTexA and progTexB then
                    local fullStacksByte = ClampByte(floor(stacks))
                    if onCooldown and cdProgress > 0 then
                        local prog16 = min(65535, max(0, floor(cdProgress * 65535 + 0.5)))
                        local pHigh = band(rshift(prog16, 8), 0xFF)
                        local pLow = band(prog16, 0xFF)
                        local durByte = EncodeCooldownByte(totalDuration)
                        local prog8Byte = ClampByte(floor(cdProgress * 255 + 0.5))
                        progTexA:SetColorTexture(pHigh / 255, pLow / 255, durByte / 255, 1)
                        progTexB:SetColorTexture(prog8Byte / 255, fullStacksByte / 255, 0, 1)
                        row1XorR = bxor(bxor(row1XorR, pHigh), prog8Byte)
                        row1XorG = bxor(bxor(row1XorG, pLow), fullStacksByte)
                        row1XorB = bxor(row1XorB, durByte)
                    else
                        progTexA:SetColorTexture(0, 0, 0, 1)
                        progTexB:SetColorTexture(0, fullStacksByte / 255, 0, 1)
                        row1XorG = bxor(row1XorG, fullStacksByte)
                    end
                end
            else
                texB:SetColorTexture(0, 0, poolIdx / 255, 1)
                row0XorB = bxor(row0XorB, poolIdx)
                if progTexA and progTexB then
                    progTexA:SetColorTexture(0, 0, 0, 1)
                    progTexB:SetColorTexture(0, 0, 0, 1)
                end
            end
        end
    end

    -- Protocol v2 Extension (x=234..239)
    local freeByte = ClampByte(freePoolKeyCount)
    pixels[234]:SetColorTexture(PROTOCOL_VERSION / 255, CLIENT_FLAG / 255, freeByte / 255, 1)
    row0XorR = bxor(row0XorR, PROTOCOL_VERSION)
    row0XorG = bxor(row0XorG, CLIENT_FLAG)
    row0XorB = bxor(row0XorB, freeByte)

    local rotTotal = ClampByte(#rotationBindings)
    local rotFrameIdx = 0
    if rotTotal > 0 then
        local pageCount = max(1, ceil(rotTotal / ROTATION_SLOTS_PER_FRAME))
        rotFrameIdx = rotationCursor % pageCount
        if shouldAdvance then
            rotationHoldCounter = rotationHoldCounter + 1
            if rotationHoldCounter >= ROTATION_HOLD_TICKS then
                rotationHoldCounter = 0
                rotationCursor = (rotationCursor + 1) % pageCount
            end
        end
    end
    local macroTotal = ClampByte(#macroBindings)
    pixels[235]:SetColorTexture(rotTotal / 255, rotFrameIdx / 255, macroTotal / 255, 1)
    row0XorR = bxor(row0XorR, rotTotal)
    row0XorG = bxor(row0XorG, rotFrameIdx)
    row0XorB = bxor(row0XorB, macroTotal)

    local startRotIdx = rotFrameIdx * ROTATION_SLOTS_PER_FRAME + 1
    for i = 0, ROTATION_SLOTS_PER_FRAME - 1 do
        local entry = rotationBindings[startRotIdx + i]
        local rr, rg, rb = 0, 0, 0
        if entry and entry.actionId and entry.actionId > 0 and entry.poolIndex and entry.poolIndex > 0 then
            rr = band(rshift(entry.actionId, 8), 0xFF)
            rg = band(entry.actionId, 0xFF)
            rb = ClampByte(entry.poolIndex)
        end
        pixels[236 + i]:SetColorTexture(rr / 255, rg / 255, rb / 255, 1)
        row0XorR = bxor(row0XorR, rr)
        row0XorG = bxor(row0XorG, rg)
        row0XorB = bxor(row0XorB, rb)
    end

    -- Row 1 x=234..235: Hearthstone Cooldown Mini-Slot
    local hasHs, hsUsable, hsOnCd, hsCdByte, hsDurByte, hsPHigh, hsPLow, hsProg8 = QueryHearthstoneTelemetry(now)
    local hsMask = 0
    if hasHs then
        hsMask = 1
        if hsUsable then hsMask = bor(hsMask, 2) end
        if hsOnCd then hsMask = bor(hsMask, 16) end
    end
    progressPixels[234]:SetColorTexture(hsCdByte / 255, hsMask / 255, hsDurByte / 255, 1)
    row1XorR = bxor(row1XorR, hsCdByte)
    row1XorG = bxor(row1XorG, hsMask)
    row1XorB = bxor(row1XorB, hsDurByte)

    progressPixels[235]:SetColorTexture(hsPHigh / 255, hsPLow / 255, hsProg8 / 255, 1)
    row1XorR = bxor(row1XorR, hsPHigh)
    row1XorG = bxor(row1XorG, hsPLow)
    row1XorB = bxor(row1XorB, hsProg8)

    -- Row 1 x=236..239: WDA_/WDC_ Macro Time-Multiplexing (2-part packet per macro)
    local r1Px = {
        { 0, 0, 0 },
        { 0, 0, 0 },
        { 0, 0, 0 },
        { 0, 0, 0 },
    }
    if macroTotal > 0 then
        local totalSteps = macroTotal * 2
        local step = macroRotationStep % totalSteps
        local macroIdx = floor(step / 2) + 1
        local part = step % 2
        if shouldAdvance then
            macroHoldCounter = macroHoldCounter + 1
            if macroHoldCounter >= ROTATION_HOLD_TICKS then
                macroHoldCounter = 0
                macroRotationStep = (step + 1) % totalSteps
            end
        end

        local m = macroBindings[macroIdx]
        if m and m.poolIndex and m.poolIndex > 0 then
            local hdr = bor(lshift(part, 7), lshift(macroRevision, 6), lshift(m.scope, 5), band(m.macroSlot, 0x1F))
            local nb = m.suffixBytes
            if part == 0 then
                local fid = SafeNumber(m.iconFileDataID)
                local fidR = band(rshift(fid, 16), 0xFF)
                local fidG = band(rshift(fid, 8), 0xFF)
                local fidB = band(fid, 0xFF)
                r1Px[1] = { hdr, ClampByte(m.poolIndex), ClampByte(m.suffixLen) }
                r1Px[2] = { fidR, fidG, fidB }
                r1Px[3] = { nb[1] or 0, nb[2] or 0, nb[3] or 0 }
                r1Px[4] = { nb[4] or 0, nb[5] or 0, nb[6] or 0 }
            else
                r1Px[1] = { hdr, ClampByte(m.poolIndex), nb[7] or 0 }
                r1Px[2] = { nb[8] or 0, nb[9] or 0, nb[10] or 0 }
                r1Px[3] = { nb[11] or 0, nb[12] or 0, nb[13] or 0 }
                r1Px[4] = { nb[14] or 0, nb[15] or 0, nb[16] or 0 }
            end
        end
    end

    for i = 0, 3 do
        local c = r1Px[i + 1]
        progressPixels[236 + i]:SetColorTexture(c[1] / 255, c[2] / 255, c[3] / 255, 1)
        row1XorR = bxor(row1XorR, c[1])
        row1XorG = bxor(row1XorG, c[2])
        row1XorB = bxor(row1XorB, c[3])
    end

    -- x=240: Row 0 & Row 1 XOR Checksums
    pixels[240]:SetColorTexture(row0XorR / 255, row0XorG / 255, row0XorB / 255, 1)
    progressPixels[240]:SetColorTexture(row1XorR / 255, row1XorG / 255, row1XorB / 255, 1)
end

local elapsedAccumulator = 0
telemetryFrame:SetScript("OnUpdate", function(self, elapsed)
    elapsedAccumulator = elapsedAccumulator + SafeNumber(elapsed)
    if elapsedAccumulator >= UPDATE_INTERVAL then
        elapsedAccumulator = min(UPDATE_INTERVAL, elapsedAccumulator - UPDATE_INTERVAL)
        UpdateTelemetry(true)
    end
end)

-- ============================================================================
-- 7. DYNAMIC ZERO-COLLISION RUNTIME KEYBINDING ALLOCATOR & EVENT HANDLER
-- ============================================================================

local bindingOwner = CreateFrame("Frame", "WoWDeckBindingOwnerFrame", UIParent)
local secureButtons = {}
local staticActionButtons = {}
local macroButtons = {}
local needsBindingUpdate = false
local isAllocatingBindings = false
local RefreshOptionsPanel = function() end
local optionsCategory = nil

local function ShouldUseKeyDown()
    if GetCVarBool then
        local ok, val = pcall(GetCVarBool, "ActionButtonUseKeyDown")
        if ok and val ~= nil then
            return val and true or false
        end
    end
    if GetCVar then
        local ok, raw = pcall(GetCVar, "ActionButtonUseKeyDown")
        if ok and raw ~= nil then
            return raw == "1" or raw == "true"
        end
    end
    return true
end

local function ApplyButtonClickMode(btn, isSecure)
    if not btn or InCombatLockdown() then
        return
    end
    local useDown = ShouldUseKeyDown()
    btn:RegisterForClicks(useDown and "AnyDown" or "AnyUp")
    if isSecure and btn.SetAttribute then
        btn:SetAttribute("useOnKeyDown", useDown)
    end
end

local function HasNativeBinding(cmd)
    if not cmd or cmd == "" then
        return false
    end
    if GetBindingIndex then
        local ok, idx = pcall(GetBindingIndex, cmd)
        if ok and idx ~= nil then
            return true
        end
    end
    if _G["BINDING_NAME_" .. cmd] ~= nil then
        return true
    end
    return false
end

-- Priority-ordered static utility & group actions (39 total).
-- Never steal player keys: if fewer free pool keys remain, highest priorities are bound first.
local STATIC_ACTION_DEFS = {
    -- Priority 1: Hearthstone (outside action bars, dedicated cooldown slot in telemetry Row 1)
    { actionId = 501, kind = "secure_item", item = "item:" .. HEARTHSTONE_ITEM_ID },
    -- Priority 2: Native Interaction
    { actionId = 401, kind = "binding", binding = "INTERACTTARGET" },
    -- Priority 3: Group Tools
    { actionId = 301, kind = "lua", callback = function() if DoReadyCheck then DoReadyCheck() end end },
    { actionId = 302, kind = "lua", callback = function() if C_PartyInfo and C_PartyInfo.DoCountdown then C_PartyInfo.DoCountdown(10) end end },
    -- Priority 4: Raid Target Markers (1..8 + Clear)
    { actionId = 101, kind = "binding", binding = "RAIDTARGET1" },
    { actionId = 102, kind = "binding", binding = "RAIDTARGET2" },
    { actionId = 103, kind = "binding", binding = "RAIDTARGET3" },
    { actionId = 104, kind = "binding", binding = "RAIDTARGET4" },
    { actionId = 105, kind = "binding", binding = "RAIDTARGET5" },
    { actionId = 106, kind = "binding", binding = "RAIDTARGET6" },
    { actionId = 107, kind = "binding", binding = "RAIDTARGET7" },
    { actionId = 108, kind = "binding", binding = "RAIDTARGET8" },
    { actionId = 109, kind = "binding", binding = "RAIDTARGETNONE" },
    -- Priority 5: World Ping System (5 commands)
    { actionId = 201, kind = "binding_or_macro", binding = "PING", macro = "/ping" },
    { actionId = 202, kind = "binding_or_macro", binding = "PINGATTACK", macro = "/ping attack" },
    { actionId = 203, kind = "binding_or_macro", binding = "PINGWARNING", macro = "/ping warning" },
    { actionId = 204, kind = "binding_or_macro", binding = "PINGONMYWAY", macro = "/ping onmyway" },
    { actionId = 205, kind = "binding_or_macro", binding = "PINGASSIST", macro = "/ping assist" },
    -- Priority 6: World Markers (Forever & Retail native via /wm [@cursor] 1..8 and /cwm all)
    { actionId = 111, kind = "secure_macro", macro = "/wm [@cursor] 1" },
    { actionId = 112, kind = "secure_macro", macro = "/wm [@cursor] 2" },
    { actionId = 113, kind = "secure_macro", macro = "/wm [@cursor] 3" },
    { actionId = 114, kind = "secure_macro", macro = "/wm [@cursor] 4" },
    { actionId = 115, kind = "secure_macro", macro = "/wm [@cursor] 5" },
    { actionId = 116, kind = "secure_macro", macro = "/wm [@cursor] 6" },
    { actionId = 117, kind = "secure_macro", macro = "/wm [@cursor] 7" },
    { actionId = 118, kind = "secure_macro", macro = "/wm [@cursor] 8" },
    { actionId = 119, kind = "secure_macro", macro = "/cwm all" },
    -- Priority 7: Emotes (direct Lua API via DoEmote, no chat simulation)
    { actionId = 411, kind = "lua", callback = function() if DoEmote then DoEmote("WAVE") end end },
    { actionId = 412, kind = "lua", callback = function() if DoEmote then DoEmote("DANCE") end end },
    { actionId = 413, kind = "lua", callback = function() if DoEmote then DoEmote("CHEER") end end },
    { actionId = 414, kind = "lua", callback = function() if DoEmote then DoEmote("LAUGH") end end },
    { actionId = 415, kind = "lua", callback = function() if DoEmote then DoEmote("THANK") end end },
    { actionId = 416, kind = "lua", callback = function() if DoEmote then DoEmote("HELLO") end end },
    { actionId = 417, kind = "lua", callback = function() if DoEmote then DoEmote("BYE") end end },
    { actionId = 418, kind = "lua", callback = function() if DoEmote then DoEmote("APPLAUD") end end },
    { actionId = 419, kind = "lua", callback = function() if DoEmote then DoEmote("BOW") end end },
    { actionId = 420, kind = "lua", callback = function() if DoEmote then DoEmote("SALUTE") end end },
    { actionId = 421, kind = "lua", callback = function() if DoEmote then DoEmote("SIT") end end },
    { actionId = 422, kind = "lua", callback = function() if DoEmote then DoEmote("CRY") end end },
}

local function ConfigureSecureButtonForSlot(btn, sdIndex)
    if InCombatLockdown() then
        needsBindingUpdate = true
        return
    end

    if sdIndex >= 1 and sdIndex <= 12 then
        local blizzBtnName = SD_INDEX_TO_BLIZZ_BTN_NAME[sdIndex]
        local blizzBtn = blizzBtnName and _G[blizzBtnName] or nil
        if blizzBtn then
            btn:SetAttribute("type", "click")
            btn:SetAttribute("clickbutton", blizzBtn)
        else
            btn:SetAttribute("type", "action")
            btn:SetAttribute("action", SD_INDEX_TO_WOW_SLOT[sdIndex])
        end
    elseif sdIndex >= 13 and sdIndex <= 96 then
        local wowSlot = SD_INDEX_TO_WOW_SLOT[sdIndex]
        btn:SetAttribute("type", "action")
        btn:SetAttribute("action", wowSlot)
    elseif sdIndex >= 97 and sdIndex <= 106 then
        local stanceIndex = sdIndex - 96
        local stanceBtn = GetStanceButton(stanceIndex)
        if stanceBtn then
            btn:SetAttribute("type", "click")
            btn:SetAttribute("clickbutton", stanceBtn)
        else
            local numForms = GetNumShapeshiftForms and SafeNumber(GetNumShapeshiftForms()) or 0
            local spellID = 0
            if GetShapeshiftFormInfo and stanceIndex >= 1 and stanceIndex <= numForms then
                local _, _, _, sID = GetShapeshiftFormInfo(stanceIndex)
                spellID = SafeNumber(sID)
            end
            if spellID > 0 then
                btn:SetAttribute("type", "spell")
                btn:SetAttribute("spell", spellID)
            else
                btn:SetAttribute("type", "click")
            end
        end
    elseif sdIndex >= 107 and sdIndex <= 116 then
        local petIndex = sdIndex - 106
        local petBtn = GetPetButton(petIndex)
        if petBtn then
            btn:SetAttribute("type", "click")
            btn:SetAttribute("clickbutton", petBtn)
        else
            btn:SetAttribute("type", "pet")
            btn:SetAttribute("action", petIndex)
        end
    end
end

local function IsCandidateKeyFreeInWoW(wowKey)
    if not wowKey or wowKey == "" then
        return false
    end
    if PROTECTED_KEYS[wowKey] then
        return false
    end
    if GetBindingAction then
        local existingAction = GetBindingAction(wowKey, false)
        if existingAction and existingAction ~= "" then
            return false
        end
    end
    return true
end

local function EnsureStaticActionButton(def, isSecure)
    local btnName = "WoWDeckStaticBtn" .. def.actionId
    local existing = staticActionButtons[def.actionId]
    if existing then
        ApplyButtonClickMode(existing.frame, existing.isSecure)
        return existing.frame, btnName
    end

    local template = isSecure and "SecureActionButtonTemplate" or nil
    local btn = CreateFrame("Button", btnName, UIParent, template)
    btn:SetSize(1, 1)
    btn:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 0, 0)
    btn:SetAlpha(0)
    btn:EnableMouse(false)
    ApplyButtonClickMode(btn, isSecure)
    if isSecure then
        if def.kind == "secure_item" then
            btn:SetAttribute("type", "item")
            btn:SetAttribute("item", def.item)
        else
            btn:SetAttribute("type", "macro")
            btn:SetAttribute("macrotext", def.macro)
        end
    else
        local cb = def.callback
        btn:SetScript("OnClick", function(self, button, down)
            if down ~= nil and down ~= ShouldUseKeyDown() then
                return
            end
            if cb then
                cb()
            end
        end)
    end
    btn:Show()
    staticActionButtons[def.actionId] = { frame = btn, isSecure = isSecure }
    return btn, btnName
end

local function ApplyAllButtonClickModes()
    if InCombatLockdown() then
        needsBindingUpdate = true
        return
    end
    for s = 1, MAX_SLOTS do
        local btn = secureButtons[s]
        if btn then
            ApplyButtonClickMode(btn, true)
        end
    end
    for _, entry in pairs(staticActionButtons) do
        if entry and entry.frame then
            ApplyButtonClickMode(entry.frame, entry.isSecure)
        end
    end
    for _, mBtn in pairs(macroButtons) do
        if mBtn then
            ApplyButtonClickMode(mBtn, true)
        end
    end
    RefreshOptionsPanel()
end

local function TruncateUtf8Bytes(str, maxBytes)
    local out = {}
    for i = 1, maxBytes do
        out[i] = 0
    end
    if type(str) ~= "string" or str == "" then
        return out, 0
    end

    local totalLen = 0
    local pos = 1
    local strLen = #str
    while pos <= strLen do
        local b = string.byte(str, pos)
        local charLen = 1
        if b >= 240 then
            charLen = 4
        elseif b >= 224 then
            charLen = 3
        elseif b >= 192 then
            charLen = 2
        end
        if pos + charLen - 1 > strLen or totalLen + charLen > maxBytes then
            break
        end
        for offset = 0, charLen - 1 do
            totalLen = totalLen + 1
            out[totalLen] = string.byte(str, pos + offset)
        end
        pos = pos + charLen
    end
    return out, totalLen
end

local function ResolveMacroIconFileDataID(macroIndex, rawIconTex)
    local fid = ResolveTextureToFileDataID(rawIconTex, nil, nil, nil)
    if fid == 0 or fid == QUESTION_MARK_ICON_ID then
        if GetMacroSpell then
            local okS, s1, _, s3 = pcall(GetMacroSpell, macroIndex)
            if okS then
                local spellRef = (SafeNumber(s3) > 0 and s3) or s1
                if spellRef then
                    local tex = nil
                    if C_Spell and C_Spell.GetSpellTexture then
                        local okT, t = pcall(C_Spell.GetSpellTexture, spellRef)
                        if okT and t then tex = t end
                    end
                    if not tex and GetSpellTexture then
                        local okT, t = pcall(GetSpellTexture, spellRef)
                        if okT and t then tex = t end
                    end
                    if tex then
                        local sfid = ResolveTextureToFileDataID(tex, nil, nil, nil)
                        if sfid > 0 and sfid ~= QUESTION_MARK_ICON_ID then
                            fid = sfid
                        end
                    end
                end
            end
        end
    end

    if fid == 0 or fid == QUESTION_MARK_ICON_ID then
        if GetMacroItem then
            local okI, itemName, itemLink = pcall(GetMacroItem, macroIndex)
            if okI and (itemLink or itemName) then
                local ref = itemLink or itemName
                local tex = nil
                if C_Item and C_Item.GetItemIconByID then
                    local okT, t = pcall(C_Item.GetItemIconByID, ref)
                    if okT and t then tex = t end
                end
                if not tex and GetItemIcon then
                    local okT, t = pcall(GetItemIcon, ref)
                    if okT and t then tex = t end
                end
                if tex then
                    local ifid = ResolveTextureToFileDataID(tex, nil, nil, nil)
                    if ifid > 0 and ifid ~= QUESTION_MARK_ICON_ID then
                        fid = ifid
                    end
                end
            end
        end
    end

    if fid == 0 then
        fid = QUESTION_MARK_ICON_ID
    end
    return fid
end

local function ScanPrefixMacros()
    local list = {}
    if not GetMacroInfo then
        return list
    end

    -- Account macros: 1..120 (exact prefix WDA_)
    for macroIndex = 1, 120 do
        if #list >= MAX_PREFIX_MACROS then
            break
        end
        local ok, name, iconTex = pcall(GetMacroInfo, macroIndex)
        if ok and type(name) == "string" and string.sub(name, 1, 4) == "WDA_" then
            local suffix = string.sub(name, 5)
            local suffixBytes, suffixLen = TruncateUtf8Bytes(suffix, 16)
            list[#list + 1] = {
                macroIndex = macroIndex,
                scope = 0,
                name = name,
                suffixBytes = suffixBytes,
                suffixLen = suffixLen,
                iconFileDataID = ResolveMacroIconFileDataID(macroIndex, iconTex),
            }
        end
    end

    -- Character macros: 121..138 (exact prefix WDC_)
    for macroIndex = 121, 138 do
        if #list >= MAX_PREFIX_MACROS then
            break
        end
        local ok, name, iconTex = pcall(GetMacroInfo, macroIndex)
        if ok and type(name) == "string" and string.sub(name, 1, 4) == "WDC_" then
            local suffix = string.sub(name, 5)
            local suffixBytes, suffixLen = TruncateUtf8Bytes(suffix, 16)
            list[#list + 1] = {
                macroIndex = macroIndex,
                scope = 1,
                name = name,
                suffixBytes = suffixBytes,
                suffixLen = suffixLen,
                iconFileDataID = ResolveMacroIconFileDataID(macroIndex, iconTex),
            }
        end
    end

    return list
end

local function EnsureMacroActionButton(macroSlot, macroIndex)
    local btnName = "WoWDeckMacroBtn" .. macroSlot
    local btn = macroButtons[macroSlot]
    if not btn then
        btn = CreateFrame("Button", btnName, UIParent, "SecureActionButtonTemplate")
        btn:SetSize(1, 1)
        btn:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 0, 0)
        btn:SetAlpha(0)
        btn:EnableMouse(false)
        btn:Show()
        macroButtons[macroSlot] = btn
    end
    ApplyButtonClickMode(btn, true)
    btn:SetAttribute("type", "macro")
    btn:SetAttribute("macro", macroIndex)
    return btn, btnName
end

local function AllocateDynamicZeroCollisionBindings()
    if InCombatLockdown() then
        needsBindingUpdate = true
        return false
    end
    if isAllocatingBindings then
        return false
    end

    isAllocatingBindings = true

    ClearOverrideBindings(bindingOwner)

    local usedPoolIndices = {}
    local searchCursor = 1

    -- 1. Bind all 116 Action / Stance / Pet slots first
    for sdIndex = 1, MAX_SLOTS do
        local btnName = "WoWDeckSecureBtn" .. sdIndex
        local btn = secureButtons[sdIndex]
        if not btn then
            btn = CreateFrame("Button", btnName, UIParent, "SecureActionButtonTemplate")
            btn:SetSize(1, 1)
            btn:SetPoint("TOPLEFT", UIParent, "TOPLEFT", 0, 0)
            btn:SetAlpha(0)
            btn:EnableMouse(false)
            ApplyButtonClickMode(btn, true)
            btn:Show()
            secureButtons[sdIndex] = btn
        else
            ApplyButtonClickMode(btn, true)
        end

        ConfigureSecureButtonForSlot(btn, sdIndex)

        local assignedPoolIdx = nil
        while searchCursor <= TOTAL_CANDIDATES do
            local candidateKey = CANDIDATE_KEY_POOL[searchCursor]
            local idx = searchCursor
            searchCursor = searchCursor + 1

            if IsCandidateKeyFreeInWoW(candidateKey) then
                assignedPoolIdx = idx
                usedPoolIndices[idx] = true
                break
            end
        end

        if not assignedPoolIdx then
            for fallbackIdx = 1, TOTAL_CANDIDATES do
                if not usedPoolIndices[fallbackIdx] then
                    assignedPoolIdx = fallbackIdx
                    usedPoolIndices[fallbackIdx] = true
                    break
                end
            end
        end

        if assignedPoolIdx then
            slotToPoolIndex[sdIndex] = assignedPoolIdx
            local candidateKey = CANDIDATE_KEY_POOL[assignedPoolIdx]
            SetOverrideBindingClick(bindingOwner, false, candidateKey, btnName, "LeftButton")
        end
    end

    -- 2. Bind static utility & group actions strictly from remaining free pool keys (never overwrite user keys)
    rotationBindings = {}
    rotationCursor = 0
    staticActionsBoundCount = 0

    for _, def in ipairs(STATIC_ACTION_DEFS) do
        local assignedStaticPoolIdx = nil
        while searchCursor <= TOTAL_CANDIDATES do
            local candidateKey = CANDIDATE_KEY_POOL[searchCursor]
            local idx = searchCursor
            searchCursor = searchCursor + 1

            if not usedPoolIndices[idx] and IsCandidateKeyFreeInWoW(candidateKey) then
                assignedStaticPoolIdx = idx
                usedPoolIndices[idx] = true
                break
            end
        end

        if not assignedStaticPoolIdx then
            break
        end

        local candidateKey = CANDIDATE_KEY_POOL[assignedStaticPoolIdx]
        local useNativeBinding = false
        if def.kind == "binding" then
            useNativeBinding = true
        elseif def.kind == "binding_or_macro" then
            useNativeBinding = HasNativeBinding(def.binding)
        end

        if useNativeBinding then
            SetOverrideBinding(bindingOwner, false, candidateKey, def.binding)
        else
            local isSecureBtn = (def.kind == "secure_item" or def.kind == "secure_macro" or def.kind == "binding_or_macro")
            local _, staticBtnName = EnsureStaticActionButton(def, isSecureBtn)
            SetOverrideBindingClick(bindingOwner, false, candidateKey, staticBtnName, "LeftButton")
        end

        staticActionsBoundCount = staticActionsBoundCount + 1
        rotationBindings[#rotationBindings + 1] = {
            actionId = def.actionId,
            poolIndex = assignedStaticPoolIdx,
        }
    end

    -- 3. Bind WDA_/WDC_ prefix macros (max 20, lowest priority in the 255-key pool; 0 macros = 0 keys used)
    macroBindings = {}
    macroBindingsBoundCount = 0
    macroRotationStep = 0
    macroRevision = (macroRevision + 1) % 2

    local foundMacros = ScanPrefixMacros()
    for _, macroDef in ipairs(foundMacros) do
        if macroBindingsBoundCount >= MAX_PREFIX_MACROS then
            break
        end
        local assignedMacroPoolIdx = nil
        while searchCursor <= TOTAL_CANDIDATES do
            local candidateKey = CANDIDATE_KEY_POOL[searchCursor]
            local idx = searchCursor
            searchCursor = searchCursor + 1

            if not usedPoolIndices[idx] and IsCandidateKeyFreeInWoW(candidateKey) then
                assignedMacroPoolIdx = idx
                usedPoolIndices[idx] = true
                break
            end
        end

        if not assignedMacroPoolIdx then
            break
        end

        macroBindingsBoundCount = macroBindingsBoundCount + 1
        local candidateKey = CANDIDATE_KEY_POOL[assignedMacroPoolIdx]
        local _, macroBtnName = EnsureMacroActionButton(macroBindingsBoundCount, macroDef.macroIndex)
        SetOverrideBindingClick(bindingOwner, false, candidateKey, macroBtnName, "LeftButton")

        macroBindings[#macroBindings + 1] = {
            macroSlot = macroBindingsBoundCount,
            macroIndex = macroDef.macroIndex,
            scope = macroDef.scope,
            name = macroDef.name,
            suffixBytes = macroDef.suffixBytes,
            suffixLen = macroDef.suffixLen,
            iconFileDataID = macroDef.iconFileDataID,
            poolIndex = assignedMacroPoolIdx,
        }
    end

    ScanAllBonusBarSlotsOutOfCombat()

    local usedCount = 0
    local freeCount = 0
    for idx = 1, TOTAL_CANDIDATES do
        if usedPoolIndices[idx] then
            usedCount = usedCount + 1
        elseif IsCandidateKeyFreeInWoW(CANDIDATE_KEY_POOL[idx]) then
            freeCount = freeCount + 1
        end
    end
    usedPoolKeyCount = usedCount
    freePoolKeyCount = freeCount

    needsBindingUpdate = false
    isAllocatingBindings = false
    RefreshOptionsPanel()
    return true
end

if not InCombatLockdown() then
    AllocateDynamicZeroCollisionBindings()
else
    needsBindingUpdate = true
end

bindingOwner:RegisterEvent("PLAYER_LOGIN")
bindingOwner:RegisterEvent("PLAYER_ENTERING_WORLD")
bindingOwner:RegisterEvent("PLAYER_REGEN_ENABLED")
bindingOwner:RegisterEvent("ACTIONBAR_SLOT_CHANGED")
bindingOwner:RegisterEvent("SPELLS_CHANGED")
bindingOwner:RegisterEvent("UPDATE_SHAPESHIFT_FORMS")
bindingOwner:RegisterEvent("UNIT_SPELLCAST_SUCCEEDED")
bindingOwner:RegisterEvent("UI_SCALE_CHANGED")
bindingOwner:RegisterEvent("DISPLAY_SIZE_CHANGED")
bindingOwner:RegisterEvent("CVAR_UPDATE")
bindingOwner:RegisterEvent("UPDATE_MACROS")

local function SafeReallocate()
    if InCombatLockdown() then
        needsBindingUpdate = true
        RefreshOptionsPanel()
        return false
    end
    if isAllocatingBindings then
        return false
    end
    local ok = AllocateDynamicZeroCollisionBindings()
    UpdateTelemetry(false)
    return ok
end

bindingOwner:SetScript("OnEvent", function(self, event, arg1, arg2, arg3)
    if event == "UNIT_SPELLCAST_SUCCEEDED" then
        if arg1 == "player" or arg1 == "pet" then
            local castSpellID = SafeNumber(arg3)
            if castSpellID > 0 then
                local baseCD = spellBaseCooldown[castSpellID] or 0
                if baseCD > GCD_THRESHOLD then
                    local endTime = SafeNumber(GetTime()) + baseCD
                    for s = 1, MAX_SLOTS do
                        if slotSpellID[s] == castSpellID then
                            activeCooldownEnd[s] = endTime
                            activeCooldownDuration[s] = baseCD
                        end
                    end
                    for w = 1, 180 do
                        if wowSlotSpellID[w] == castSpellID then
                            wowSlotCooldownEnd[w] = endTime
                            wowSlotCooldownDuration[w] = baseCD
                        end
                    end
                end
            end
        end
    elseif event == "PLAYER_LOGIN" or event == "PLAYER_ENTERING_WORLD" then
        LayoutTelemetryPixels()
        SafeReallocate()
        if event == "PLAYER_ENTERING_WORLD" then
            CheckGraphicsCVarsOnce()
        end
    elseif event == "PLAYER_REGEN_ENABLED" then
        if needsBindingUpdate then
            SafeReallocate()
        else
            ScanAllBonusBarSlotsOutOfCombat()
            UpdateTelemetry(false)
        end
        RefreshOptionsPanel()
    elseif event == "CVAR_UPDATE" then
        if arg1 == "ActionButtonUseKeyDown" or arg1 == "ACTION_BUTTON_USE_KEY_DOWN" then
            ApplyAllButtonClickModes()
        elseif arg1 == "contrast" or arg1 == "brightness" or arg1 == "gamma" then
            RefreshOptionsPanel()
        end
    elseif event == "ACTIONBAR_SLOT_CHANGED" or event == "SPELLS_CHANGED" then
        if not InCombatLockdown() then
            ScanAllBonusBarSlotsOutOfCombat()
            UpdateTelemetry(false)
        end
    elseif event == "UPDATE_MACROS" then
        if InCombatLockdown() then
            needsBindingUpdate = true
        else
            SafeReallocate()
        end
    elseif event == "UPDATE_SHAPESHIFT_FORMS" then
        UpdateTelemetry(false)
    elseif event == "UI_SCALE_CHANGED" or event == "DISPLAY_SIZE_CHANGED" then
        LayoutTelemetryPixels()
        UpdateTelemetry(false)
        if C_Timer and C_Timer.After then
            C_Timer.After(0.2, function()
                LayoutTelemetryPixels()
                UpdateTelemetry(false)
            end)
            C_Timer.After(0.5, function()
                LayoutTelemetryPixels()
                UpdateTelemetry(false)
            end)
        end
    end
end)

-- ============================================================================
-- 8. NATIVE INGAME OPTIONS MENU (Settings-API, Localized via GetLocale)
-- ============================================================================

local function InitializeOptionsPanel()
    local panel = CreateFrame("Frame", "WoWDeckOptionsPanel", UIParent)
    panel.name = ADDON_DISPLAY_NAME

    local title = panel:CreateFontString(nil, "ARTWORK", "GameFontNormalLarge")
    title:SetPoint("TOPLEFT", 16, -16)
    title:SetText(ADDON_DISPLAY_NAME)

    local subtitle = panel:CreateFontString(nil, "ARTWORK", "GameFontHighlightSmall")
    subtitle:SetPoint("TOPLEFT", title, "BOTTOMLEFT", 0, -6)
    subtitle:SetWidth(560)
    subtitle:SetJustifyH("LEFT")
    subtitle:SetText(L.OPT_SUBTITLE)

    local poolHeader = panel:CreateFontString(nil, "ARTWORK", "GameFontNormal")
    poolHeader:SetPoint("TOPLEFT", subtitle, "BOTTOMLEFT", 0, -18)
    poolHeader:SetText(L.OPT_POOL_HEADER)

    local poolValue = panel:CreateFontString(nil, "ARTWORK", "GameFontHighlight")
    poolValue:SetPoint("TOPLEFT", poolHeader, "BOTTOMLEFT", 0, -6)
    poolValue:SetWidth(560)
    poolValue:SetJustifyH("LEFT")

    local cvarHeader = panel:CreateFontString(nil, "ARTWORK", "GameFontNormal")
    cvarHeader:SetPoint("TOPLEFT", poolValue, "BOTTOMLEFT", 0, -16)
    cvarHeader:SetText(L.OPT_CVAR_HEADER)

    local cvarValue = panel:CreateFontString(nil, "ARTWORK", "GameFontHighlight")
    cvarValue:SetPoint("TOPLEFT", cvarHeader, "BOTTOMLEFT", 0, -6)
    cvarValue:SetWidth(560)
    cvarValue:SetJustifyH("LEFT")

    local keydownHeader = panel:CreateFontString(nil, "ARTWORK", "GameFontNormal")
    keydownHeader:SetPoint("TOPLEFT", cvarValue, "BOTTOMLEFT", 0, -16)
    keydownHeader:SetText(L.OPT_KEYDOWN_HEADER)

    local keydownValue = panel:CreateFontString(nil, "ARTWORK", "GameFontHighlight")
    keydownValue:SetPoint("TOPLEFT", keydownHeader, "BOTTOMLEFT", 0, -6)
    keydownValue:SetWidth(560)
    keydownValue:SetJustifyH("LEFT")

    local resyncBtn = CreateFrame("Button", "WoWDeckOptionsResyncButton", panel, "UIPanelButtonTemplate")
    resyncBtn:SetSize(230, 26)
    resyncBtn:SetPoint("TOPLEFT", keydownValue, "BOTTOMLEFT", 0, -18)
    resyncBtn:SetText(L.OPT_RESYNC_BTN)

    local statusFeedback = panel:CreateFontString(nil, "ARTWORK", "GameFontHighlightSmall")
    statusFeedback:SetPoint("LEFT", resyncBtn, "RIGHT", 12, 0)
    statusFeedback:SetWidth(330)
    statusFeedback:SetJustifyH("LEFT")
    statusFeedback:SetText("")

    local hintText = panel:CreateFontString(nil, "ARTWORK", "GameFontDisableSmall")
    hintText:SetPoint("TOPLEFT", resyncBtn, "BOTTOMLEFT", 0, -18)
    hintText:SetWidth(560)
    hintText:SetJustifyH("LEFT")
    hintText:SetText(L.OPT_HINT)

    RefreshOptionsPanel = function()
        poolValue:SetText(string.format(L.OPT_POOL_FMT, usedPoolKeyCount, freePoolKeyCount, staticActionsBoundCount, macroBindingsBoundCount))
        if freePoolKeyCount <= 0 then
            poolValue:SetTextColor(1.0, 0.35, 0.35)
        elseif freePoolKeyCount <= 10 then
            poolValue:SetTextColor(1.0, 0.78, 0.25)
        else
            poolValue:SetTextColor(0.35, 1.0, 0.55)
        end

        local isOk, contrast, brightness, gamma = GetGraphicsCVarStatus()
        if isOk then
            cvarValue:SetText(L.OPT_CVAR_OK)
            cvarValue:SetTextColor(0.35, 1.0, 0.55)
        else
            cvarValue:SetText(string.format(L.OPT_CVAR_WARN_FMT, contrast, brightness, gamma))
            cvarValue:SetTextColor(1.0, 0.35, 0.35)
        end

        keydownValue:SetText(ShouldUseKeyDown() and L.OPT_KEYDOWN_DOWN or L.OPT_KEYDOWN_UP)
    end

    resyncBtn:SetScript("OnClick", function()
        if InCombatLockdown() then
            needsBindingUpdate = true
            statusFeedback:SetText(L.OPT_RESYNC_COMBAT)
            statusFeedback:SetTextColor(1.0, 0.78, 0.25)
            return
        end
        LayoutTelemetryPixels()
        SafeReallocate()
        statusFeedback:SetText(string.format(L.OPT_RESYNC_OK, freePoolKeyCount))
        statusFeedback:SetTextColor(0.35, 1.0, 0.55)
    end)

    panel:SetScript("OnShow", function()
        RefreshOptionsPanel()
        statusFeedback:SetText("")
    end)

    RefreshOptionsPanel()

    if Settings and Settings.RegisterCanvasLayoutCategory and Settings.RegisterAddOnCategory then
        optionsCategory = Settings.RegisterCanvasLayoutCategory(panel, panel.name)
        Settings.RegisterAddOnCategory(optionsCategory)
    elseif InterfaceOptions_AddCategory then
        InterfaceOptions_AddCategory(panel)
    end
end

InitializeOptionsPanel()

SLASH_WOWDECK1 = "/wowdeck"
SlashCmdList["WOWDECK"] = function(msg)
    local cmd = type(msg) == "string" and msg:lower():match("^%s*(.-)%s*$") or ""
    local corner = cmd:match("^strip%s+(%a+)$")
    if corner == "top" or corner == "bottom" then
        WoWDeckBridgeRetailDB = WoWDeckBridgeRetailDB or {}
        WoWDeckBridgeRetailDB.stripCorner = corner
        LayoutTelemetryPixels()
        print("|cff00ff98" .. ADDON_DISPLAY_NAME .. ":|r data strip moved to the " .. corner .. " left.")
        return
    end

    if cmd == "options" or cmd == "config" or cmd == "settings" then
        if Settings and Settings.OpenToCategory and optionsCategory and optionsCategory.GetID then
            Settings.OpenToCategory(optionsCategory:GetID())
            return
        elseif InterfaceOptionsFrame_OpenToCategory then
            InterfaceOptionsFrame_OpenToCategory(ADDON_DISPLAY_NAME)
            return
        end
    end

    if InCombatLockdown() then
        needsBindingUpdate = true
        print("|cff00ff98" .. ADDON_DISPLAY_NAME .. ":|r " .. L.OPT_RESYNC_COMBAT)
    else
        LayoutTelemetryPixels()
        SafeReallocate()
        local k1 = CANDIDATE_KEY_POOL[slotToPoolIndex[1] or 1] or "?"
        local k2 = CANDIDATE_KEY_POOL[slotToPoolIndex[2] or 2] or "?"
        print("|cff00ff98" .. ADDON_DISPLAY_NAME .. ":|r 116 slots + " .. staticActionsBoundCount .. " static actions + " .. macroBindingsBoundCount .. " macros active (free pool keys: " .. freePoolKeyCount .. " / 255, Slot 1 -> " .. k1 .. ", Slot 2 -> " .. k2 .. ").")
    end
end
