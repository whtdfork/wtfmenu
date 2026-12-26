import io
import runpy
from unittest.mock import patch
from urllib.error import HTTPError

helper = runpy.run_path('security/read-site-key.py')
for code, expected in [(403,43),(404,1),(500,1)]:
    error=HTTPError('https://example.invalid',code,'test',{},io.BytesIO(b'{"error":{"details":[{"reason":"TEST"}]}}'))
    with patch('subprocess.check_output',return_value='dummy'),patch('urllib.request.urlopen',side_effect=error) as request:
        try:
            helper['main']()
        except SystemExit as exc:
            assert exc.code==expected
        else:
            raise AssertionError('Expected HTTP failure')
        assert request.call_args.args[0].get_header('X-goog-user-project')=='whtdfork-df24a'
