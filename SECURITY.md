# Security

## Reporting a problem

If you find a security problem in MyReads, please report it privately,
not in a public issue, so servers can be updated before it's known:

1. Open the repository's **Security** tab.
2. Press **Report a vulnerability** and describe what you found, how to
   reproduce it, and what it lets someone do.

You'll hear back within 7 days. Once a fix is out, the release notes say
what was fixed, and you're credited if you'd like to be.

## Supported versions

Security fixes go into the newest release of MyReads 3.x. Run
`git pull` and `docker compose up -d --pull always` to update
([Updating](docs/SELF-HOSTING.md#updating)).

| Version | Gets security fixes |
| --- | --- |
| 3.x, newest | Yes |
| Older 3.x | Update to the newest |
| 2.x and older | No |

## More

- [How MyReads protects your data](docs/SECURITY-MODEL.md): what it
  defends against, the rules the code keeps, the risks it accepts, and a
  checklist for running a server safely.
- [What MyReads keeps about you](docs/PRIVACY.md).
- [Every other page of the docs](docs/README.md).
- [If you think your server was broken into](docs/SELF-HOSTING.md#if-you-think-your-server-was-broken-into).
