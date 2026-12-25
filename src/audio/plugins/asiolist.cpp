// The driver list of the ASIO SDK passes char strings to Windows, so it only compiles without UNICODE.
#undef UNICODE
#undef _UNICODE
#include <host/pc/asiolist.cpp>
