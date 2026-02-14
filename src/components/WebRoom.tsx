import { useState, useRef, useEffect } from 'react';
import Picker from '@emoji-mart/react';
import data from '@emoji-mart/data';
import { signOut } from 'firebase/auth';
import { auth } from '@/lib/firebase';
import { db } from '@/lib/firestore';
import {
  collection,
  addDoc,
  doc,
  setDoc,
  getDoc,
  onSnapshot,
  query,
  orderBy,
  serverTimestamp,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { ScrollArea } from '@/components/ui/scroll-area';
import { Tabs, TabsList, TabsTrigger, TabsContent } from '@/components/ui/tabs';
import { Smile, Send, Users, Settings, Plus, MessageCircle, Users2 } from 'lucide-react';
import roomBackground from '@/assets/room-background.jpg';


interface Message {
  id: string;
  user: string;
  content: string;
  timestamp: Date;
  isOwn: boolean;
  avatar?: string;
}

interface WebRoomProps {
  user: User;
  onLogout: () => void;
}

interface LocalUser {
  id: string;
  name: string;
  status: 'online' | 'away' | 'offline';
  avatar?: string;
}

const WebRoom = ({ user, onLogout }: WebRoomProps) => {
  // State for direct messaging
  const [dmUserId, setDmUserId] = useState('');
  const [dmError, setDmError] = useState<string | null>(null);
  const [dmLoading, setDmLoading] = useState(false);
  const [activeRoomId, setActiveRoomId] = useState<string | null>(null);
  const [activeGroupId, setActiveGroupId] = useState<string | null>(null);
  const [dmMessages, setDmMessages] = useState<Message[]>([]);
  const [dmTarget, setDmTarget] = useState<{uid: string, user_id: string} | null>(null);
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const inputRef = useRef<HTMLInputElement>(null);
  const handleLogout = async () => {
    await signOut(auth);
    onLogout();
  };

  const handleEmojiSelect = (emoji: any) => {
    setNewMessage((prev) => prev + (emoji.native || emoji.emojis || ''));
    setShowEmojiPicker(false);
    setTimeout(() => {
      inputRef.current?.focus();
    }, 0);
  };
  const [chatMode, setChatMode] = useState<'group' | 'personal'>('group');
  const [messages, setMessages] = useState<Message[]>([]);

  const [newMessage, setNewMessage] = useState('');
  // Group chat state
  const [groups, setGroups] = useState<any[]>([]); // { id, name, members }
  const [groupUnseen, setGroupUnseen] = useState<{[groupId: string]: boolean}>({});
  // Listen for groups the user is a member of
  useEffect(() => {
    const q = query(collection(db, 'groups'));
    const unsub = onSnapshot(q, (snapshot) => {
      const userGroups = snapshot.docs
        .map(doc => ({ id: doc.id, ...doc.data() }))
        .filter((g: any) => g.members?.includes(user.uid));
      setGroups(userGroups);
    });
    return () => unsub();
  }, [user.uid]);

  // Listen for unseen messages in each group
  useEffect(() => {
    if (!groups.length) return;
    const unsubs: (() => void)[] = [];
    const newUnseen: {[groupId: string]: boolean} = {};
    groups.forEach(group => {
      const q = query(collection(db, `groups/${group.id}/messages`), orderBy('timestamp', 'desc'));
      const unsub = onSnapshot(q, (snapshot) => {
        if (!snapshot.size) return;
        const lastMsg = snapshot.docs[0].data();
        // If last message is not by self and group is not open, mark as unseen
        if (lastMsg.sender !== user.uid && activeGroupId !== group.id) {
          newUnseen[group.id] = true;
        } else {
          newUnseen[group.id] = false;
        }
        setGroupUnseen(prev => ({ ...prev, ...newUnseen }));
      });
      unsubs.push(unsub);
    });
    return () => { unsubs.forEach(u => u()); };
  }, [groups, activeGroupId, user.uid]);
  const [groupName, setGroupName] = useState('');
  const [groupUserIds, setGroupUserIds] = useState<string>('');
  const [groupError, setGroupError] = useState<string | null>(null);
  const [groupLoading, setGroupLoading] = useState(false);
  const [showGroupModal, setShowGroupModal] = useState(false);

  // Create group handler
  const handleCreateGroup = async (e: React.FormEvent) => {
    e.preventDefault();
    setGroupError(null);
    setGroupLoading(true);
    try {
      const userIds = groupUserIds.split(',').map(id => id.trim()).filter(Boolean);
      if (userIds.length < 2) {
        setGroupError('Add at least 2 members (comma separated user IDs)');
        setGroupLoading(false);
        return;
      }
      if (!groupName.trim()) {
        setGroupError('Enter a group name');
        setGroupLoading(false);
        return;
      }
      // Lookup all user_ids to get their uids
      const memberUids: string[] = [];
      for (const userId of userIds) {
        const userIdDoc = await getDoc(doc(db, 'user_ids', userId));
        if (!userIdDoc.exists()) {
          setGroupError(`User ID not found: ${userId}`);
          setGroupLoading(false);
          return;
        }
        memberUids.push(userIdDoc.data().uid);
      }
      // Add self
      if (!memberUids.includes(user.uid)) memberUids.push(user.uid);
      // Create group doc
      const groupDoc = await addDoc(collection(db, 'groups'), {
        name: groupName,
        members: memberUids,
        member_ids: [...userIds, user.displayName || ''],
        createdAt: serverTimestamp(),
      });
      setShowGroupModal(false);
      setGroupName('');
      setGroupUserIds('');
      setActiveGroupId(groupDoc.id);
    } catch (err: any) {
      setGroupError(err.message || 'Failed to create group.');
    } finally {
      setGroupLoading(false);
    }
  };
  const [groupMessages, setGroupMessages] = useState<Message[]>([]);

  const messagesEndRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = () => {
    messagesEndRef.current?.scrollIntoView({ behavior: "smooth" });
  };

  // Auto-scroll to bottom when group messages change
  useEffect(() => {
    if (chatMode === 'group') scrollToBottom();
  }, [groupMessages, chatMode]);

  // Auto-scroll to bottom when DM messages change
  useEffect(() => {
    if (chatMode === 'personal') scrollToBottom();
  }, [dmMessages, chatMode]);


  // Send message to Firestore for DM
  const handleSendDmMessage = async () => {
    if (!activeRoomId || !newMessage.trim()) return;
    await addDoc(collection(db, `rooms/${activeRoomId}/messages`), {
      sender: user.uid,
      content: newMessage,
      timestamp: serverTimestamp(),
    });
    setNewMessage('');
  };

  // Send message to Firestore for Group
  const handleSendGroupMessage = async () => {
    if (!activeGroupId || !newMessage.trim()) return;
    await addDoc(collection(db, `groups/${activeGroupId}/messages`), {
      sender: user.uid,
      content: newMessage,
      timestamp: serverTimestamp(),
    });
    setNewMessage('');
  };

  const handleKeyPress = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      if (chatMode === 'personal' && activeRoomId) {
        handleSendDmMessage();
      } else if (chatMode === 'group' && activeGroupId) {
        handleSendGroupMessage();
      }
    }
  };
  // Real-time listener for group messages
  useEffect(() => {
    if (chatMode === 'group' && activeGroupId) {
      const q = query(collection(db, `groups/${activeGroupId}/messages`), orderBy('timestamp'));
      const unsub = onSnapshot(q, (snapshot) => {
        setGroupMessages(snapshot.docs.map(doc => ({
          id: doc.id,
          user: doc.data().sender,
          content: doc.data().content,
          timestamp: doc.data().timestamp?.toDate?.() || new Date(),
          isOwn: doc.data().sender === user.uid,
        })));
      });
      return () => unsub();
    }
  }, [chatMode, activeGroupId, user.uid]);
  // Create or join a DM room by user_id
  const handleStartDm = async (e: React.FormEvent) => {
    e.preventDefault();
    setDmError(null);
    setDmLoading(true);
    try {
      if (!dmUserId.trim()) {
        setDmError('Please enter a user ID.');
        setDmLoading(false);
        return;
      }
      if (dmUserId === user.uid) {
        setDmError('You cannot chat with yourself.');
        setDmLoading(false);
        return;
      }
      // Lookup user_id -> uid
      const userIdDoc = await getDoc(doc(db, 'user_ids', dmUserId));
      if (!userIdDoc.exists()) {
        setDmError('User not found.');
        setDmLoading(false);
        return;
      }
      const targetUid = userIdDoc.data().uid;
      if (targetUid === user.uid) {
        setDmError('You cannot chat with yourself.');
        setDmLoading(false);
        return;
      }
      setDmTarget({ uid: targetUid, user_id: dmUserId });
      // Create a unique room id for the two users (sorted uids)
      const roomId = [user.uid, targetUid].sort().join('_');
      setActiveRoomId(roomId);
      // Create room doc if not exists
      await setDoc(doc(db, 'rooms', roomId), {
        users: [user.uid, targetUid],
        user_ids: [user.displayName || '', dmUserId],
        createdAt: serverTimestamp(),
      }, { merge: true });
      // Listen for messages
      const q = query(collection(db, `rooms/${roomId}/messages`), orderBy('timestamp'));
      return onSnapshot(q, (snapshot) => {
        setDmMessages(snapshot.docs.map(doc => ({
          id: doc.id,
          user: doc.data().sender,
          content: doc.data().content,
          timestamp: doc.data().timestamp?.toDate?.() || new Date(),
          isOwn: doc.data().sender === user.uid,
        })));
      });
    } catch (err: any) {
      setDmError(err.message || 'Failed to start chat.');
    } finally {
      setDmLoading(false);
    }
  };

  const formatTime = (date: Date) => {
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  };

  const getStatusColor = (status: LocalUser['status']) => {
    switch (status) {
      case 'online': return 'status-online';
      case 'away': return 'status-away';
      case 'offline': return 'status-offline';
      default: return 'status-offline';
    }
  };

  return (
    <div className="h-screen flex overflow-hidden relative">
      {/* Animated Background */}
      <div 
        className="room-background"
        style={{
          backgroundImage: `url(${roomBackground})`,
          backgroundSize: 'cover',
          backgroundPosition: 'center',
          filter: 'blur(1px) brightness(0.7)'
        }}
      />
      
      {/* Floating ambient lights */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-20 left-20 w-32 h-32 bg-room-glow/20 rounded-full blur-xl floating animation-delay-0" />
        <div className="absolute top-40 right-32 w-24 h-24 bg-accent/30 rounded-full blur-lg floating animation-delay-1000" />
        <div className="absolute bottom-32 left-40 w-20 h-20 bg-primary/20 rounded-full blur-lg floating animation-delay-2000" />
      </div>

      {/* Navigation Sidebar */}
  <Card className="w-72 sm:w-80 glass border-0 rounded-none flex flex-col min-w-0 max-w-full">
        <div className="p-6 border-b border-glass-border">
          <div className="flex items-center justify-between mb-4">
            <h2 className="text-xl font-bold whitespace-nowrap">Secret Room</h2>
            <div className="flex gap-2">
              <Button variant="ghost" size="icon" onClick={() => setShowGroupModal(true)} title="Create Group">
                <Plus className="h-4 w-4" />
              </Button>
              <Button variant="ghost" size="icon">
                <Settings className="h-4 w-4" />
              </Button>
              <Button variant="outline" size="sm" onClick={handleLogout} className="ml-2">
                Logout
              </Button>
            </div>
        {/* Group Creation Modal */}
        {showGroupModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center">
            {/* Overlay */}
            <div className="absolute inset-0 bg-black/60 backdrop-blur-sm" onClick={() => setShowGroupModal(false)} />
            {/* Modal Card */}
            <div className="relative z-10 w-full max-w-md mx-auto">
              <div className="bg-white rounded-2xl shadow-2xl p-8 border border-gray-200">
                <button className="absolute top-3 right-4 text-2xl text-gray-400 hover:text-gray-600 font-bold" onClick={() => setShowGroupModal(false)} aria-label="Close">&times;</button>
                <h2 className="text-2xl font-extrabold mb-6 text-center text-primary">Create Group</h2>
                <form onSubmit={handleCreateGroup} className="space-y-5">
                  <div>
                    <label className="block text-sm font-semibold mb-2 text-gray-700">Add Members</label>
                    <Input
                      value={groupUserIds}
                      onChange={e => setGroupUserIds(e.target.value)}
                      placeholder="Enter user IDs, separated by commas (e.g. user1, user2)"
                      className="rounded-lg border-gray-300 focus:border-primary focus:ring-2 focus:ring-primary/30 text-base px-4 py-2"
                      required
                    />
                    <span className="text-xs text-gray-400">Add at least 2 user IDs (besides yourself)</span>
                  </div>
                  <div>
                    <label className="block text-sm font-semibold mb-2 text-gray-700">Group Name</label>
                    <Input
                      value={groupName}
                      onChange={e => setGroupName(e.target.value)}
                      placeholder="Enter group name"
                      className="rounded-lg border-gray-300 focus:border-primary focus:ring-2 focus:ring-primary/30 text-base px-4 py-2"
                      required
                    />
                  </div>
                  {groupError && <div className="text-red-500 text-xs text-center">{groupError}</div>}
                  <Button type="submit" className="w-full rounded-lg text-base py-2 font-semibold" disabled={groupLoading}>
                    {groupLoading ? 'Creating...' : 'Create Group'}
                  </Button>
                </form>
              </div>
            </div>
          </div>
        )}
          </div>
          
          {/* Navigation Tabs */}
          <Tabs value={chatMode} onValueChange={(value) => setChatMode(value as 'group' | 'personal')}>
            <TabsList className="grid w-full grid-cols-2 bg-room-surface/50">
              <TabsTrigger value="group" className="flex items-center gap-2 text-xs">
                <Users2 className="h-3 w-3" />
                Groups
              </TabsTrigger>
              <TabsTrigger value="personal" className="flex items-center gap-2 text-xs">
                <MessageCircle className="h-3 w-3" />
                Personal
              </TabsTrigger>
            </TabsList>
          </Tabs>
        </div>
        
        <ScrollArea className="flex-1 p-4">
          {chatMode === 'group' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-muted-foreground">GROUP CHATS</h3>
              </div>
              
              {/* List all groups user is a member of */}
              <div className="space-y-2">
                {groups.map(group => (
                  <div
                    key={group.id}
                    className={`flex items-center gap-3 p-3 rounded-lg cursor-pointer border border-glass-border bg-room-surface/30 hover:bg-room-surface/50 transition-colors ${activeGroupId === group.id ? 'ring-2 ring-primary' : ''}`}
                    onClick={() => {
                      setActiveGroupId(group.id);
                      setGroupUnseen(prev => ({ ...prev, [group.id]: false }));
                    }}
                  >
                    <div className="w-10 h-10 rounded-lg bg-primary/20 flex items-center justify-center">
                      <Users2 className="h-5 w-5 text-primary" />
                    </div>
                    <div className="flex-1">
                      <p className="font-medium text-sm">{group.name}</p>
                    </div>
                    {groupUnseen[group.id] && (
                      <Badge variant="destructive" className="text-xs px-2">+</Badge>
                    )}
                  </div>
                ))}
              </div>
              
            </div>
          )}
          
          {chatMode === 'personal' && (
            <div className="space-y-3">
              <div className="flex items-center justify-between mb-3">
                <h3 className="text-sm font-medium text-muted-foreground">DIRECT MESSAGES</h3>
              </div>
              <form onSubmit={handleStartDm} className="flex gap-2 mb-2">
                <Input
                  value={dmUserId}
                  onChange={e => setDmUserId(e.target.value)}
                  placeholder="Enter user ID to chat"
                  className="flex-1"
                  required
                />
                <Button type="submit" size="sm" disabled={dmLoading}>
                  {dmLoading ? 'Starting...' : 'Start Chat'}
                </Button>
              </form>
              {dmError && <div className="text-red-500 text-xs mb-2">{dmError}</div>}
              {/* Removed personal room info from sidebar */}
            </div>
          )}
        </ScrollArea>
      </Card>

      {/* Chat Area */}
  <div className="flex-1 flex flex-col min-w-0">
        {/* Chat Header */}
        <div className="p-4 border-b border-glass-border bg-room-surface/60">
          {chatMode === 'group' && activeGroupId ? (
            <div className="flex items-center gap-3">
              <Users2 className="h-5 w-5 text-primary" />
              <span className="font-semibold text-lg">
                {groups.find(g => g.id === activeGroupId)?.name || 'Group'}
              </span>
              <span className="text-xs text-muted-foreground ml-2">
                Members: {groups.find(g => g.id === activeGroupId)?.members?.length || 0}
              </span>
            </div>
          ) : chatMode === 'personal' && dmTarget ? (
            <div className="flex items-center gap-3">
              <Avatar className="w-8 h-8">
                <AvatarFallback>{dmTarget.user_id?.[0]?.toUpperCase()}</AvatarFallback>
              </Avatar>
              <span className="font-semibold text-lg">{dmTarget.user_id}</span>
            </div>
          ) : null}
        </div>

        {/* Messages Area */}
        <ScrollArea className="flex-1 p-6">
          <div className="space-y-4">
            {chatMode === 'group' && activeGroupId
              ? groupMessages.map((message) => {
                  // Try to get user name from group members (member_ids) or fallback to user id
                  const group = groups.find(g => g.id === activeGroupId);
                  let senderUserId = message.user;
                  if (group && group.members && group.member_ids) {
                    const idx = group.members.indexOf(message.user);
                    if (idx !== -1 && group.member_ids[idx]) {
                      senderUserId = group.member_ids[idx];
                    }
                  }
                  return (
                    <div
                      key={message.id}
                      className={`flex gap-3 ${message.isOwn ? 'justify-end' : 'justify-start'}`}
                    >
                      <div className={`flex flex-col ${message.isOwn ? 'items-end' : 'items-start'}`}>
                        {/* Show sender name above message, except for own messages (optional: show 'You') */}
                        <span className="text-xs font-semibold text-muted-foreground mb-1">
                          {message.isOwn ? 'You' : senderUserId}
                        </span>
                        <div className={message.isOwn ? 'message-bubble-own' : 'message-bubble-other'}>
                          {message.content}
                        </div>
                        <span className="text-xs text-muted-foreground mt-1">
                          {formatTime(message.timestamp)}
                        </span>
                      </div>
                    </div>
                  );
                })
              : chatMode === 'personal' && activeRoomId
              ? dmMessages.map((message) => (
                  <div
                    key={message.id}
                    className={`flex gap-3 ${message.isOwn ? 'justify-end' : 'justify-start'}`}
                  >
                    <div className={`flex flex-col ${message.isOwn ? 'items-end' : 'items-start'}`}>
                      <div className={message.isOwn ? 'message-bubble-own' : 'message-bubble-other'}>
                        {message.content}
                      </div>
                      <span className="text-xs text-muted-foreground mt-1">
                        {formatTime(message.timestamp)}
                      </span>
                    </div>
                  </div>
                ))
              : null}
            <div ref={messagesEndRef} />
          </div>
        </ScrollArea>

        {/* Message Input */}
        <Card className="glass border-0 rounded-none p-4">
          <div className="flex gap-3 items-end">
            <div className="flex-1">
              <div className="flex gap-2 items-center bg-room-surface rounded-full px-4 py-3">
                <div className="relative">
                  <Button
                    variant="ghost"
                    size="icon"
                    className="h-8 w-8 rounded-full"
                    type="button"
                    onClick={() => setShowEmojiPicker((v) => !v)}
                  >
                    <Smile className="h-4 w-4" />
                  </Button>
                  {showEmojiPicker && (
                    <div className="absolute left-0 bottom-12 z-50">
                      <Picker data={data} onEmojiSelect={handleEmojiSelect} theme="light" />
                    </div>
                  )}
                </div>
                <Input
                  ref={inputRef}
                  value={newMessage}
                  onChange={(e) => setNewMessage(e.target.value)}
                  onKeyPress={handleKeyPress}
                  placeholder="Type your message..."
                  className="border-0 bg-transparent focus:ring-0 focus:border-0 px-2"
                />
              </div>
            </div>
            {chatMode === 'personal' && activeRoomId ? (
              <Button onClick={handleSendDmMessage} size="icon" className="rounded-full h-12 w-12">
                <Send className="h-4 w-4" />
              </Button>
            ) : chatMode === 'group' && activeGroupId ? (
              <Button onClick={handleSendGroupMessage} size="icon" className="rounded-full h-12 w-12">
                <Send className="h-4 w-4" />
              </Button>
            ) : (
              <Button disabled size="icon" className="rounded-full h-12 w-12 opacity-50 cursor-not-allowed">
                <Send className="h-4 w-4" />
              </Button>
            )}
          </div>
        </Card>
      </div>
    </div>
  );
};

export default WebRoom;