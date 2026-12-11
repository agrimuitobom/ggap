// 招待まわり（招待一覧が空になる不具合の修正）のテスト
jest.mock('./firebase', () => ({ db: {} }));

const mockGetDocs = jest.fn();
const mockGetDoc = jest.fn();
const mockSetDoc = jest.fn();
const mockUpdateDoc = jest.fn();
const mockWhere = jest.fn();

jest.mock('firebase/firestore', () => ({
  // このプロジェクトのテスト設定（resetMocks）では jest.fn の中身がテストごとに消えるので、ふつうの関数にする
  collection: (db, name) => ({ name }),
  doc: (dbOrCol, name, id) => (id ? { name, id } : { name: dbOrCol && dbOrCol.name, id: 'new-invite-id' }),
  query: (col, ...conds) => ({ col, conds }),
  where: (...args) => mockWhere(...args),
  getDocs: (...args) => mockGetDocs(...args),
  getDoc: (...args) => mockGetDoc(...args),
  setDoc: (...args) => mockSetDoc(...args),
  updateDoc: (...args) => mockUpdateDoc(...args),
  deleteDoc: jest.fn(),
  serverTimestamp: () => 'SERVER_TIME',
  arrayUnion: (v) => ({ union: v }),
  arrayRemove: (v) => ({ remove: v }),
  writeBatch: jest.fn(),
  orderBy: jest.fn(),
  limit: jest.fn()
}));

// eslint-disable-next-line import/first
import {
  normalizeInviteEmail,
  inviteMemberToOrganization,
  getUserInvitations,
  acceptInvitation
} from './organizationService';

const future = { toDate: () => new Date(Date.now() + 86400000) };
const past = { toDate: () => new Date(Date.now() - 86400000) };
const inviteSnap = (id, data) => ({ id, data: () => data });

beforeEach(() => {
  mockSetDoc.mockResolvedValue(undefined);
  mockUpdateDoc.mockResolvedValue(undefined);
  mockWhere.mockImplementation((field, op, value) => ({ field, op, value }));
});

describe('normalizeInviteEmail', () => {
  it('前後の空白を除き、小文字にそろえる', () => {
    expect(normalizeInviteEmail('  Taro.Yamada+P4X@Gmail.com ')).toBe('taro.yamada+p4x@gmail.com');
    expect(normalizeInviteEmail('')).toBe('');
    expect(normalizeInviteEmail(undefined)).toBe('');
  });
});

describe('inviteMemberToOrganization', () => {
  it('宛先を小文字にそろえ、組織名を招待に写す', async () => {
    await inviteMemberToOrganization('org1', ' Foo@Example.COM', 'member', 'admin1', '岩国農場');
    const saved = mockSetDoc.mock.calls[0][1];
    expect(saved.email).toBe('foo@example.com');
    expect(saved.organizationName).toBe('岩国農場');
    expect(saved.organizationId).toBe('org1');
    expect(saved.status).toBe('pending');
  });
});

describe('getUserInvitations', () => {
  it('組織を読めなくても（参加前は権限がない）、招待に写した組織名で一覧に出す', async () => {
    mockGetDocs.mockResolvedValue({
      docs: [inviteSnap('inv1', { organizationId: 'org1', organizationName: '岩国農場', role: 'member', expiresAt: future })]
    });
    mockGetDoc.mockRejectedValue(Object.assign(new Error('Missing or insufficient permissions.'), { code: 'permission-denied' }));

    const list = await getUserInvitations('Foo@Example.com');

    expect(mockWhere).toHaveBeenCalledWith('email', '==', 'foo@example.com');
    expect(list).toHaveLength(1);
    expect(list[0].organization).toEqual({ id: 'org1', name: '岩国農場' });
  });

  it('組織名を写していない古い招待も、一覧から消さずに出す', async () => {
    mockGetDocs.mockResolvedValue({
      docs: [inviteSnap('inv1', { organizationId: 'org1', role: 'member', expiresAt: future })]
    });
    mockGetDoc.mockRejectedValue(new Error('permission-denied'));

    const list = await getUserInvitations('foo@example.com');

    expect(list).toHaveLength(1);
    expect(list[0].organization.id).toBe('org1');
    expect(list[0].organization.name).toBeTruthy();
  });

  it('組織を読めるときは組織の情報を使い、期限切れの招待は出さない', async () => {
    mockGetDocs.mockResolvedValue({
      docs: [
        inviteSnap('inv1', { organizationId: 'org1', organizationName: '古い名前', role: 'member', expiresAt: future }),
        inviteSnap('inv2', { organizationId: 'org2', role: 'member', expiresAt: past })
      ]
    });
    mockGetDoc.mockResolvedValue({ id: 'org1', exists: () => true, data: () => ({ name: '新しい名前', description: '説明' }) });

    const list = await getUserInvitations('foo@example.com');

    expect(list).toHaveLength(1);
    expect(list[0].organization).toEqual({ id: 'org1', name: '新しい名前', description: '説明' });
  });
});

describe('acceptInvitation', () => {
  it('加入するメンバーシップに招待IDを付け、そのあと招待を承認済みにする', async () => {
    mockGetDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ organizationId: 'org1', role: 'member', status: 'pending', expiresAt: future })
    });

    await acceptInvitation('inv1', 'user1');

    const [memberRef, memberData] = mockSetDoc.mock.calls[0];
    expect(memberRef).toEqual({ name: 'organizationMembers', id: 'user1_org1' });
    expect(memberData).toMatchObject({ organizationId: 'org1', userId: 'user1', role: 'member', invitationId: 'inv1' });
    const lastUpdate = mockUpdateDoc.mock.calls[mockUpdateDoc.mock.calls.length - 1];
    expect(lastUpdate[0]).toEqual({ name: 'organizationInvitations', id: 'inv1' });
    expect(lastUpdate[1]).toMatchObject({ status: 'accepted', acceptedBy: 'user1' });
  });

  it('承認待ちでない招待は承認しない', async () => {
    mockGetDoc.mockResolvedValue({
      exists: () => true,
      data: () => ({ organizationId: 'org1', role: 'member', status: 'accepted', expiresAt: future })
    });

    await expect(acceptInvitation('inv1', 'user1')).rejects.toThrow();
    expect(mockSetDoc).not.toHaveBeenCalled();
  });
});
