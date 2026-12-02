import unittest
import ai

URL = 'https://api.deepseek.com/chat/completions'


class DeepSeekTests(unittest.TestCase):
    def test_thinking_is_off_and_json_is_named(self):
        body = {'model': 'm', 'messages': [{'role': 'system', 'content': '输出 {"dishes":[]}'}], 'response_format': {'type': 'json_object'}}
        sent = ai.adapt(URL, body)
        self.assertEqual(sent['thinking'], {'type': 'disabled'})
        self.assertIn('JSON', sent['messages'][0]['content'])
        self.assertEqual(len(body['messages']), 1)
        named = {**body, 'messages': [{'role': 'system', 'content': '输出JSON {}'}]}
        self.assertEqual(ai.adapt(URL, named)['messages'], named['messages'])

    def test_other_services_are_untouched(self):
        body = {'messages': [], 'response_format': {'type': 'json_object'}}
        self.assertIs(ai.adapt('http://127.0.0.1:3000/v1/chat/completions', body), body)
        self.assertIsNone(ai.adapt(URL, None))


if __name__ == '__main__':
    unittest.main()
