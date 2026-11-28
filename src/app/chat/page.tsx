import ChatInterface from '@/components/chat/ChatInterface';

export default function ChatPage() {
  return (
    <div className="container mx-auto px-4 py-10 md:py-14">
      <h1 className="section-title">Messages</h1>
      <p className="section-lede mt-2">
        Conversations with hosts and fellow students. Enquiries you send from
        a listing arrive here as new threads.
      </p>
      <div className="mt-9">
        <ChatInterface />
      </div>
    </div>
  );
}
