import { useState } from 'react';
import { auth } from '@/lib/firebase';
import { db } from '@/lib/firestore';
import { createUserWithEmailAndPassword, signInWithEmailAndPassword } from 'firebase/auth';
import { doc, setDoc, getDoc } from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Card } from '@/components/ui/card';
import { Label } from '@/components/ui/label';
import { MessageCircle, Users, Sparkles } from 'lucide-react';

interface AuthProps {
  onAuth: (user: User) => void;
}

const Auth = ({ onAuth }: AuthProps) => {
  const [isLogin, setIsLogin] = useState(true);
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');

  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      let userCredential;
      if (isLogin) {
        userCredential = await signInWithEmailAndPassword(auth, email, password);
      } else {
        if (!username.trim()) {
          setError('User ID is required');
          setLoading(false);
          return;
        }
        // Check if user_id is already taken
        const userIdDoc = await getDoc(doc(db, 'user_ids', username));
        if (userIdDoc.exists()) {
          setError('User ID is already taken');
          setLoading(false);
          return;
        }
        userCredential = await createUserWithEmailAndPassword(auth, email, password);
        // Store user info in users collection
        await setDoc(doc(db, 'users', userCredential.user.uid), {
          uid: userCredential.user.uid,
          email,
          user_id: username,
        });
        // Store user_id -> uid mapping for quick lookup
        await setDoc(doc(db, 'user_ids', username), {
          uid: userCredential.user.uid,
        });
      }
      onAuth(userCredential.user);
    } catch (err: any) {
      setError(err.message || 'Authentication failed');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center relative overflow-hidden">
      {/* Animated Background */}
      <div className="room-background" />
      
      {/* Floating ambient lights */}
      <div className="absolute inset-0 overflow-hidden pointer-events-none">
        <div className="absolute top-20 left-20 w-32 h-32 bg-room-glow/20 rounded-full blur-xl floating animation-delay-0" />
        <div className="absolute top-40 right-32 w-24 h-24 bg-accent/30 rounded-full blur-lg floating animation-delay-1000" />
        <div className="absolute bottom-32 left-40 w-20 h-20 bg-primary/20 rounded-full blur-lg floating animation-delay-2000" />
      </div>

      <Card className="w-full max-w-md glass p-8 m-4">
        <div className="text-center mb-8">
          <div className="flex items-center justify-center gap-3 mb-4">
            <div className="p-3 bg-gradient-to-br from-primary to-accent rounded-2xl">
              <MessageCircle className="h-8 w-8 text-primary-foreground" />
            </div>
            <h1 className="text-3xl font-bold bg-gradient-to-r from-primary to-accent bg-clip-text text-transparent">
              Web-Room
            </h1>
          </div>
          <p className="text-muted-foreground">
            {isLogin ? 'Welcome back to your cozy chat space' : 'Join the conversation in your virtual room'}
          </p>
        </div>

        <form onSubmit={handleSubmit} className="space-y-6">
          {error && <div className="text-red-500 text-sm text-center">{error}</div>}



          {!isLogin && (
            <div className="space-y-2">
              <Label htmlFor="username">User ID</Label>
              <Input
                id="username"
                value={username}
                onChange={(e) => setUsername(e.target.value)}
                placeholder="Choose a unique user ID"
                required
                className="bg-room-surface border-room-surface-elevated"
              />
            </div>
          )}

          <div className="space-y-2">
            <Label htmlFor="email">Email</Label>
            <Input
              id="email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="Enter your email"
              required
              className="bg-room-surface border-room-surface-elevated"
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="password">Password</Label>
            <Input
              id="password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Enter your password"
              required
              className="bg-room-surface border-room-surface-elevated"
            />
          </div>

          <Button type="submit" className="w-full bg-gradient-to-r from-primary to-accent hover:from-primary/90 hover:to-accent/90" disabled={loading}>
            {loading ? (isLogin ? 'Signing in...' : 'Creating account...') : (isLogin ? 'Enter the Room' : 'Create Account')}
          </Button>
        </form>

        <div className="mt-6 text-center">
          <p className="text-sm text-muted-foreground">
            {isLogin ? "Don't have an account?" : "Already have an account?"}{' '}
            <button
              onClick={() => setIsLogin(!isLogin)}
              className="text-primary hover:text-primary/80 font-medium"
            >
              {isLogin ? 'Sign up' : 'Sign in'}
            </button>
          </p>
        </div>

        {/* Features Preview */}
        <div className="mt-8 pt-6 border-t border-room-surface-elevated">
          <div className="grid grid-cols-2 gap-4 text-center">
            <div className="space-y-2">
              <div className="flex items-center justify-center">
                <Users className="h-5 w-5 text-accent" />
              </div>
              <p className="text-xs text-muted-foreground">Real-time Chat</p>
            </div>
            <div className="space-y-2">
              <div className="flex items-center justify-center">
                <Sparkles className="h-5 w-5 text-accent" />
              </div>
              <p className="text-xs text-muted-foreground">Rich Media</p>
            </div>
          </div>
        </div>
      </Card>
    </div>
  );
};

export default Auth;