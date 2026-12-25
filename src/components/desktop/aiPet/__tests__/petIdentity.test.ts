import { describe, expect, it } from 'vitest';
import { getT } from '../../../../i18n';
import {
  AI_PET_NAME_MAX_LENGTH,
  normalizeAiPetCallName,
} from '../../../../store/slices/persistence';
import {
  NAME_HIGH_PRIORITY_COOLDOWN_MS,
  NAME_SPEAK_COOLDOWN_MS,
  applyPetSelfName,
  buildAssistantWelcomeTitle,
  buildIdentityReactionLine,
  detectIdentityChange,
  injectUserCallName,
  normalizePetIdentityMemory,
  personalizePetLine,
  shouldInjectUserCallName,
} from '../petIdentity';

describe('petIdentity', () => {
  it('normalizes call names safely with whitespace collapse and length limit', () => {
    expect(normalizeAiPetCallName('  团子  ')).toBe('团子');
    expect(normalizeAiPetCallName('Little   Mochi')).toBe('Little Mochi');
    expect(normalizeAiPetCallName('a\u0000b\nc')).toBe('abc');
    expect(normalizeAiPetCallName('   ')).toBe('');
    expect(normalizeAiPetCallName(undefined)).toBe('');
    const overLong = '一二三四五六七八九十甲乙丙丁';
    expect(Array.from(normalizeAiPetCallName(overLong))).toHaveLength(AI_PET_NAME_MAX_LENGTH);
  });

  it('normalizes stored identity memory defensively', () => {
    expect(normalizePetIdentityMemory(null)).toEqual({
      lastGreetedDate: '',
      lastNameSpokenAt: 0,
      lastKnownPetName: '',
      lastKnownUserCallName: '',
    });
    expect(
      normalizePetIdentityMemory({
        lastGreetedDate: 'bad-date',
        lastNameSpokenAt: -5,
        lastKnownPetName: ' 团子 ',
        lastKnownUserCallName: ' 阿明 ',
      })
    ).toEqual({
      lastGreetedDate: '',
      lastNameSpokenAt: 0,
      lastKnownPetName: '团子',
      lastKnownUserCallName: '阿明',
    });
  });

  it('detects naming, renaming, and clearing transitions cleanly', () => {
    expect(
      detectIdentityChange({
        prevPetName: '',
        prevUserCallName: '',
        nextPetName: '团子',
        nextUserCallName: '',
      }).kind
    ).toBe('pet-named');

    expect(
      detectIdentityChange({
        prevPetName: '团子',
        prevUserCallName: '',
        nextPetName: '小橘',
        nextUserCallName: '',
      }).kind
    ).toBe('pet-renamed');

    expect(
      detectIdentityChange({
        prevPetName: '团子',
        prevUserCallName: '',
        nextPetName: '',
        nextUserCallName: '',
      }).kind
    ).toBe('pet-cleared');

    expect(
      detectIdentityChange({
        prevPetName: '团子',
        prevUserCallName: '',
        nextPetName: '团子',
        nextUserCallName: '阿明',
      }).kind
    ).toBe('user-named');

    expect(
      detectIdentityChange({
        prevPetName: '团子',
        prevUserCallName: '阿明',
        nextPetName: '团子',
        nextUserCallName: '小明',
      }).kind
    ).toBe('user-renamed');

    expect(
      detectIdentityChange({
        prevPetName: '团子',
        prevUserCallName: '阿明',
        nextPetName: '',
        nextUserCallName: '',
      }).kind
    ).toBe('both-cleared');
  });

  it('builds localized reaction lines for identity transitions', () => {
    const zh = getT('zh-CN');
    const en = getT('en');
    expect(
      buildIdentityReactionLine(
        { kind: 'pet-named', petName: '团子', userCallName: '' },
        zh
      )
    ).toContain('团子');
    expect(
      buildIdentityReactionLine(
        { kind: 'user-renamed', petName: '', userCallName: 'Alex' },
        en
      )
    ).toContain('Alex');
  });

  it('respects scene priority and cooldowns before calling the user', () => {
    const nowMs = 1_000_000;
    expect(
      shouldInjectUserCallName({
        scene: 'normal',
        userCallName: '阿明',
        lastNameSpokenAt: 0,
        nowMs,
      })
    ).toBe(false);

    expect(
      shouldInjectUserCallName({
        scene: 'greet',
        userCallName: '阿明',
        lastNameSpokenAt: nowMs - 1000,
        nowMs,
      })
    ).toBe(true);

    expect(
      shouldInjectUserCallName({
        scene: 'celebrate',
        userCallName: '阿明',
        lastNameSpokenAt: nowMs - NAME_HIGH_PRIORITY_COOLDOWN_MS + 1000,
        nowMs,
      })
    ).toBe(false);

    expect(
      shouldInjectUserCallName({
        scene: 'celebrate',
        userCallName: '阿明',
        lastNameSpokenAt: nowMs - NAME_HIGH_PRIORITY_COOLDOWN_MS,
        nowMs,
      })
    ).toBe(true);

    expect(
      shouldInjectUserCallName({
        scene: 'fed',
        userCallName: '阿明',
        lastNameSpokenAt: nowMs - NAME_SPEAK_COOLDOWN_MS + 500,
        nowMs,
        random: () => 0.1,
      })
    ).toBe(false);

    expect(
      shouldInjectUserCallName({
        scene: 'fed',
        userCallName: '阿明',
        lastNameSpokenAt: nowMs - NAME_SPEAK_COOLDOWN_MS,
        nowMs,
        random: () => 0.1,
      })
    ).toBe(true);
  });

  it('applies self name and natural user call name insertion in both languages', () => {
    expect(
      applyPetSelfName({
        text: '清晨打卡成功！今天也请多多关照这颗圆滚滚的小球',
        petName: '团子',
        isEn: false,
        scene: 'greet',
      })
    ).toBe('清晨打卡成功！今天也请多多关照团子');

    expect(
      applyPetSelfName({
        text: 'I am right here keeping you company',
        petName: 'Mochi',
        isEn: true,
        scene: 'selfAction',
        random: () => 0.1,
      })
    ).toBe('Mochi is right here keeping you company');

    expect(
      injectUserCallName({
        text: '早安呀！新的一天开始了',
        userCallName: '阿明',
        isEn: false,
        scene: 'greet',
      })
    ).toBe('早安呀，阿明！新的一天开始了');

    expect(
      injectUserCallName({
        text: '哼！转晕头啦',
        userCallName: '阿明',
        isEn: false,
        scene: 'grumpy',
      })
    ).toBe('哼！阿明，转晕头啦');

    expect(
      injectUserCallName({
        text: 'Good morning! Ready to start?',
        userCallName: 'Alex',
        isEn: true,
        scene: 'greet',
      })
    ).toBe('Good morning, Alex! Ready to start?');

    const personalized = personalizePetLine({
      text: '待办全部清空啦，好厉害！',
      petName: '团子',
      userCallName: '阿明',
      isEn: false,
      scene: 'celebrate',
      lastNameSpokenAt: 0,
      nowMs: 1_000_000,
    });
    expect(personalized.spokeUserName).toBe(true);
    expect(personalized.text).toBe('阿明！待办全部清空啦，好厉害！');
  });

  it('does not inject user name into overly long lines to protect bubble layout', () => {
    const longZh = '外面雨下得挺大的而且降温特别厉害，待会儿出门千万记得带伞穿厚外套还要小心路面滑滑的哦';
    expect(
      injectUserCallName({
        text: longZh,
        userCallName: '阿明',
        isEn: false,
        scene: 'greet',
      })
    ).toBe(longZh);
  });

  it('formats assistant welcome title according to configured names', () => {
    const zh = getT('zh-CN');
    const en = getT('en');
    expect(buildAssistantWelcomeTitle({ petName: '', userCallName: '', t: zh })).toBe(
      zh.aiAssistantTitle
    );
    expect(buildAssistantWelcomeTitle({ petName: '团子', userCallName: '阿明', t: zh })).toBe(
      '嗨，阿明，我是团子'
    );
    expect(buildAssistantWelcomeTitle({ petName: 'Mochi', userCallName: '', t: en })).toBe(
      'Hi, I am Mochi'
    );
  });
});
