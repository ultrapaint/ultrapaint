import { Avatar, AvatarFallback } from "../../components/ui/avatar.tsx";
import { Bubble, BubbleContent } from "../../components/ui/bubble.tsx";
import {
  Message,
  MessageAvatar,
  MessageContent,
  MessageFooter,
  MessageGroup,
  MessageHeader,
} from "../../components/ui/message.tsx";
import { Specimen } from "../specimen.tsx";

export default () => (
  <Specimen className="w-96" name="Received, then sent">
    <MessageGroup className="w-full">
      <Message>
        <MessageAvatar>
          <Avatar size="lg">
            <AvatarFallback>MO</AvatarFallback>
          </Avatar>
        </MessageAvatar>
        <MessageContent>
          <MessageHeader>Mira Okafor</MessageHeader>
          <Bubble variant="muted">
            <BubbleContent>Is the new header in?</BubbleContent>
          </Bubble>
        </MessageContent>
      </Message>
      <Message align="end">
        <MessageContent>
          <Bubble align="end">
            <BubbleContent>In, on every page.</BubbleContent>
          </Bubble>
          <MessageFooter>Read 14:20</MessageFooter>
        </MessageContent>
      </Message>
    </MessageGroup>
  </Specimen>
);
