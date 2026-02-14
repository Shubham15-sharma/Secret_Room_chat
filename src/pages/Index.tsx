
import { useState } from 'react';
import Auth from '@/components/Auth';
import WebRoom from '@/components/WebRoom';
import type { User } from 'firebase/auth';

const Index = () => {
  const [user, setUser] = useState<User | null>(null);

  const handleAuth = (user: User) => {
    setUser(user);
  };

  const handleLogout = () => {
    setUser(null);
  };

  return (
    <div className="h-screen overflow-hidden">
      {user ? (
        <WebRoom user={user} onLogout={handleLogout} />
      ) : (
        <Auth onAuth={handleAuth} />
      )}
    </div>
  );
};

export default Index;
